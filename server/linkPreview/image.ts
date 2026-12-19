import {
  BlockedTarget,
  assertPublicHttpUrl,
  resolveAndAssertPublicHttpUrl,
  type ResolvedPublicTarget,
} from './guard.ts'
import { pinnedFetch } from './pinnedFetch.ts'

export type ImageFailure = 'blocked' | 'timeout' | 'http' | 'not-image' | 'too-large' | 'network' | 'redirects'

export type ImageResult =
  | { readonly ok: true; readonly contentType: string; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly reason: ImageFailure }

/** Types a preview card may show. SVG is left out on purpose: an image route should not serve markup. */
export const IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]

export interface FetchImageOptions {
  readonly maxRedirects?: number
  readonly timeoutMs?: number
  readonly maxBytes?: number
  readonly fetchImpl?: typeof fetch
  readonly checkUrl?: (url: string) => Promise<URL>
}

const DEFAULTS = { maxRedirects: 4, timeoutMs: 8000, maxBytes: 2 * 1024 * 1024 }

const cancelBody = async (response: Response): Promise<void> => {
  await response.body?.cancel().catch(() => undefined)
}

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'AbortError' || (error as NodeJS.ErrnoException).code === 'ABORT_ERR')

/**
 * Fetches an image for a preview card with the same guard the page fetch uses: the target is checked
 * before the request and again after every redirect, and only image types within the size cap come back.
 */
export async function fetchImage(raw: string, options: FetchImageOptions = {}): Promise<ImageResult> {
  const maxRedirects = options.maxRedirects ?? DEFAULTS.maxRedirects
  const timeoutMs = options.timeoutMs ?? DEFAULTS.timeoutMs
  const maxBytes = options.maxBytes ?? DEFAULTS.maxBytes
  const usePinned = !options.fetchImpl && !options.checkUrl
  const doFetch = options.fetchImpl ?? fetch
  const check = options.checkUrl ?? ((url: string) => assertPublicHttpUrl(url))

  const resolveHop = async (url: string): Promise<{ url: URL; target: ResolvedPublicTarget | null }> => {
    if (usePinned) {
      const target = await resolveAndAssertPublicHttpUrl(url)
      return { url: target.url, target }
    }
    return { url: await check(url), target: null }
  }

  let current: { url: URL; target: ResolvedPublicTarget | null }
  try {
    current = await resolveHop(raw)
  } catch (error) {
    return { ok: false, reason: error instanceof BlockedTarget ? 'blocked' : 'blocked' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const headers = { accept: 'image/*', 'user-agent': 'consona-link-preview/1.0' }
  try {
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const response = current.target
        ? await pinnedFetch(current.target, { headers, signal: controller.signal })
        : await doFetch(current.url.toString(), {
            redirect: 'manual',
            signal: controller.signal,
            headers,
          })
      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location) {
        await cancelBody(response)
        if (hop === maxRedirects) return { ok: false, reason: 'redirects' }
        let next: URL
        try {
          next = new URL(location, current.url)
        } catch {
          return { ok: false, reason: 'http' }
        }
        try {
          current = await resolveHop(next.toString())
        } catch {
          return { ok: false, reason: 'blocked' }
        }
        continue
      }
      if (!response.ok) {
        await cancelBody(response)
        return { ok: false, reason: 'http' }
      }
      const type = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
      if (!IMAGE_TYPES.includes(type)) {
        await cancelBody(response)
        return { ok: false, reason: 'not-image' }
      }
      const declared = Number(response.headers.get('content-length') ?? '0')
      if (Number.isFinite(declared) && declared > maxBytes) {
        await cancelBody(response)
        return { ok: false, reason: 'too-large' }
      }
      const bytes = await readBytes(response, maxBytes)
      if (!bytes) return { ok: false, reason: 'too-large' }
      return { ok: true, contentType: type, bytes }
    }
    return { ok: false, reason: 'redirects' }
  } catch (error) {
    if (isAbortError(error)) return { ok: false, reason: 'timeout' }
    return { ok: false, reason: 'network' }
  } finally {
    clearTimeout(timer)
  }
}

async function readBytes(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(value)
    }
  }
  const joined = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return joined
}
