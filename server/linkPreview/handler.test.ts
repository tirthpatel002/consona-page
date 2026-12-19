import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import { createPreviewCache } from './cache.ts'
import { createLinkPreviewRoute } from './handler.ts'
import { createLinkPreviewImageRequestHandler, createLinkPreviewRequestHandler } from './node.ts'
import { pinnedFetch } from './pinnedFetch.ts'

const page = () =>
  new Response('<meta property="og:title" content="Tide tables">', { headers: { 'content-type': 'text/html' } })

describe('preview route', () => {
  it('answers with the page preview as json-shaped data', async () => {
    const route = createLinkPreviewRoute({
      fetchImpl: vi.fn(async () => page()),
      checkUrl: async (url) => new URL(url),
    })
    const answer = await route('https://harbour.example/tides')
    expect(answer.ok).toBe(true)
    expect(answer.title).toBe('Tide tables')
    expect(answer.siteName).toBe('harbour.example')
  })

  it('fetches a page once and answers from the cache after that', async () => {
    const fetchImpl = vi.fn(async () => page())
    const route = createLinkPreviewRoute({ fetchImpl, checkUrl: async (url) => new URL(url) })
    await route('https://harbour.example/tides')
    await route('https://harbour.example/tides')
    await route('https://harbour.example/tides#section')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('degrades to the domain with a reason when the fetch fails', async () => {
    const route = createLinkPreviewRoute({
      fetchImpl: vi.fn(async () => new Response('no', { status: 500 })),
      checkUrl: async (url) => new URL(url),
    })
    const answer = await route('https://harbour.example/down')
    expect(answer).toMatchObject({ ok: false, reason: 'http', url: 'https://harbour.example/down' })
  })

  it('refuses a private target without fetching', async () => {
    const fetchImpl = vi.fn()
    const route = createLinkPreviewRoute({ fetchImpl: fetchImpl as unknown as typeof fetch })
    const answer = await route('http://10.0.0.5/secret')
    expect(answer).toMatchObject({ ok: false, reason: 'blocked' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('preview cache', () => {
  it('expires entries after the ttl', () => {
    const cache = createPreviewCache({ ttlMs: 1000, failureTtlMs: 10 })
    cache.set('https://a.example/', { ok: true, preview: { url: 'https://a.example/' } }, 0)
    expect(cache.get('https://a.example/', 500)).toBeDefined()
    expect(cache.get('https://a.example/', 1001)).toBeUndefined()
  })

  it('forgets a failure sooner than a success', () => {
    const cache = createPreviewCache({ ttlMs: 10_000, failureTtlMs: 100 })
    cache.set('https://b.example/', { ok: false, reason: 'timeout' }, 0)
    expect(cache.get('https://b.example/', 50)).toBeDefined()
    expect(cache.get('https://b.example/', 150)).toBeUndefined()
  })

  it('bounds cache size with LRU eviction', () => {
    const cache = createPreviewCache({ ttlMs: 10_000, maxEntries: 2 })
    cache.set('https://a.example/', { ok: true, preview: { url: 'https://a.example/' } }, 0)
    cache.set('https://b.example/', { ok: true, preview: { url: 'https://b.example/' } }, 0)
    // Touch a so b is the least recently used.
    expect(cache.get('https://a.example/', 1)).toBeDefined()
    cache.set('https://c.example/', { ok: true, preview: { url: 'https://c.example/' } }, 2)
    expect(cache.size()).toBe(2)
    expect(cache.get('https://a.example/', 3)).toBeDefined()
    expect(cache.get('https://b.example/', 3)).toBeUndefined()
    expect(cache.get('https://c.example/', 3)).toBeDefined()
  })
})

describe('pinnedFetch and node handlers', () => {
  it('pins connection to the validated IP while preserving Host header', async () => {
    let seenHost: string | undefined
    const server = createServer((req, res) => {
      seenHost = req.headers.host
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<title>Pinned OK</title>')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('no port')
      const url = new URL(`http://rebind.invalid:${String(address.port)}/test`)
      const response = await pinnedFetch({ url, address: '127.0.0.1', family: 4 }, { headers: { accept: 'text/html' } })
      expect(response.status).toBe(200)
      expect(await response.text()).toBe('<title>Pinned OK</title>')
      expect(seenHost).toBe(`rebind.invalid:${String(address.port)}`)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('sets no-store on 4xx/5xx and public cache-control only on 2xx', async () => {
    const mockRes = () => {
      const headers: Record<string, string> = {}
      let body = ''
      const res = {
        statusCode: 0,
        writableEnded: false,
        setHeader: (k: string, v: string) => {
          headers[k.toLowerCase()] = v
        },
        end: (chunk?: string | Buffer) => {
          body = chunk ? chunk.toString() : ''
          res.writableEnded = true
        },
      }
      return { res: res as unknown as ServerResponse, headers, body: () => body }
    }

    const previewHandler = createLinkPreviewRequestHandler({
      fetchImpl: vi.fn(async () => page()),
      checkUrl: async (u) => new URL(u),
    })

    // 405 Method Not Allowed -> no-store
    const m405 = mockRes()
    await previewHandler({ method: 'POST', url: '/?url=https://a.example/' } as IncomingMessage, m405.res)
    expect(m405.res.statusCode).toBe(405)
    expect(m405.headers['cache-control']).toBe('no-store')

    // 400 Bad URL -> no-store
    const m400 = mockRes()
    await previewHandler({ method: 'GET', url: '/?other=1' } as IncomingMessage, m400.res)
    expect(m400.res.statusCode).toBe(400)
    expect(m400.headers['cache-control']).toBe('no-store')

    // 200 OK -> public, max-age=300
    const m200 = mockRes()
    await previewHandler({ method: 'GET', url: '/?url=https%3A%2F%2Fa.example%2F' } as IncomingMessage, m200.res)
    expect(m200.res.statusCode).toBe(200)
    expect(m200.headers['cache-control']).toBe('public, max-age=300')

    // Image route 403 -> no-store
    const imgHandler = createLinkPreviewImageRequestHandler({
      fetchImpl: vi.fn(),
    })
    const m403 = mockRes()
    await imgHandler({ method: 'GET', url: '/?url=http%3A%2F%2F127.0.0.1%2Fsecret.png' } as IncomingMessage, m403.res)
    expect(m403.res.statusCode).toBe(403)
    expect(m403.headers['cache-control']).toBe('no-store')
  })
})
