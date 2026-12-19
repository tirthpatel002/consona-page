import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP, type LookupFunction } from 'node:net'
import { Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import type { ResolvedPublicTarget } from './guard.ts'

const NULL_BODY_STATUS = new Set([101, 204, 205, 304])

const pinnedLookup =
  (address: string, family: 4 | 6): LookupFunction =>
  (_hostname, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb
    const all = typeof opts === 'object' && opts !== null && opts.all === true
    if (all) {
      ;(callback as (err: NodeJS.ErrnoException | null, addresses: { address: string; family: number }[]) => void)(
        null,
        [{ address, family }],
      )
      return
    }
    callback(null, address, family)
  }

/**
 * Issues a single HTTP(S) GET request pinned directly to the already-validated IP address so a second DNS
 * lookup cannot rebind the hostname to an internal address between validation and connect.
 */
export function pinnedFetch(
  target: ResolvedPublicTarget,
  init: { readonly headers: Readonly<Record<string, string>>; readonly signal?: AbortSignal },
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    const isHttps = target.url.protocol === 'https:'
    const host = target.url.hostname.replace(/^\[|\]$/g, '')
    const port = target.url.port ? Number(target.url.port) : isHttps ? 443 : 80
    const path = `${target.url.pathname}${target.url.search}`
    const lookup = pinnedLookup(target.address, target.family)
    const headers: Record<string, string> = {
      'accept-encoding': 'gzip, deflate, br',
      ...init.headers,
      host: target.url.host,
    }

    const onResponse = (res: IncomingMessage) => {
      const status = res.statusCode ?? 0
      if (status < 200 || status > 599) {
        res.destroy()
        reject(new Error(`Invalid HTTP status ${String(status)}`))
        return
      }
      const responseHeaders = new Headers()
      for (const [key, value] of Object.entries(res.headers)) {
        if (value === undefined) continue
        if (Array.isArray(value)) {
          for (const item of value) responseHeaders.append(key, item)
        } else {
          responseHeaders.set(key, value)
        }
      }
      if (NULL_BODY_STATUS.has(status)) {
        res.destroy()
        resolve(new Response(null, { status, headers: responseHeaders }))
        return
      }

      const encoding = (res.headers['content-encoding'] ?? '').trim().toLowerCase()
      let stream: Readable = res
      if (encoding === 'gzip' || encoding === 'x-gzip') {
        const gunzip = createGunzip()
        res.pipe(gunzip)
        gunzip.on('close', () => res.destroy())
        stream = gunzip
      } else if (encoding === 'deflate') {
        const inflate = createInflate()
        res.pipe(inflate)
        inflate.on('close', () => res.destroy())
        stream = inflate
      } else if (encoding === 'br') {
        const brotli = createBrotliDecompress()
        res.pipe(brotli)
        brotli.on('close', () => res.destroy())
        stream = brotli
      }
      const webBody = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>
      resolve(new Response(webBody, { status, headers: responseHeaders }))
    }

    const req = isHttps
      ? httpsRequest(
          {
            hostname: host,
            port,
            path,
            method: 'GET',
            headers,
            lookup,
            ...(isIP(host) ? {} : { servername: host }),
            ...(init.signal ? { signal: init.signal } : {}),
          },
          onResponse,
        )
      : httpRequest(
          {
            hostname: host,
            port,
            path,
            method: 'GET',
            headers,
            lookup,
            ...(init.signal ? { signal: init.signal } : {}),
          },
          onResponse,
        )

    req.on('error', reject)
    req.end()
  })
}
