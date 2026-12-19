import {
  BlockedTarget,
  assertPublicHttpUrl,
  resolveAndAssertPublicHttpUrl,
  type ResolvedPublicTarget,
} from './guard.ts'
import { parseLinkPreview, type LinkPreview } from './parse.ts'
import { pinnedFetch } from './pinnedFetch.ts'

export type PreviewFailure = 'blocked' | 'timeout' | 'http' | 'not-html' | 'too-large' | 'network' | 'redirects'

export type PreviewResult =
  { readonly ok: true; readonly preview: LinkPreview } | { readonly ok: false; readonly reason: PreviewFailure }

export interface FetchPreviewOptions {
  /** How many redirects to follow; each hop is checked again. */
  readonly maxRedirects?: number
  readonly timeoutMs?: number
  /** Largest HTML body to read before the head ends. Anything bigger is refused rather than truncated. */
  readonly maxBytes?: number
  /** Injected for tests: the fetch itself and the DNS check. */
  readonly fetchImpl?: typeof fetch
  readonly checkUrl?: (url: string) => Promise<URL>
}

const DEFAULTS = { maxRedirects: 5, timeoutMs: 8000, maxBytes: 2 * 1024 * 1024 }

const isHtml = (contentType: string | null): boolean =>
  (contentType ?? '').split(';')[0]?.trim().toLowerCase() === 'text/html'

const cancelBody = async (response: Response): Promise<void> => {
  await response.body?.cancel().catch(() => undefined)
}

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'AbortError' || (error as NodeJS.ErrnoException).code === 'ABORT_ERR')

/**
 * Fetches a page on the server and reads its preview. The target is checked before the first request
 * and again after every redirect, so a public host cannot bounce the server into a private network.
 */
export async function fetchPreview(raw: string, options: FetchPreviewOptions = {}): Promise<PreviewResult> {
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
    if (error instanceof BlockedTarget) return { ok: false, reason: 'blocked' }
    return { ok: false, reason: 'blocked' }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const headers = { accept: 'text/html,application/xhtml+xml', 'user-agent': 'consona-link-preview/1.0' }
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
      if (!isHtml(response.headers.get('content-type'))) {
        await cancelBody(response)
        return { ok: false, reason: 'not-html' }
      }

      const declared = Number(response.headers.get('content-length') ?? '0')
      if (Number.isFinite(declared) && declared > maxBytes) {
        await cancelBody(response)
        return { ok: false, reason: 'too-large' }
      }

      const html = await readCapped(response, maxBytes)
      if (html === null) return { ok: false, reason: 'too-large' }
      return { ok: true, preview: parseLinkPreview(html, current.url.toString()) }
    }
    return { ok: false, reason: 'redirects' }
  } catch (error) {
    if (isAbortError(error)) return { ok: false, reason: 'timeout' }
    return { ok: false, reason: 'network' }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Reads the head of the body: a preview only needs the tags in `<head>`, so reading stops there rather
 * than pulling down a whole page. A body with no head end that runs past the cap is refused, not truncated.
 */
async function readCapped(response: Response, maxBytes: number): Promise<string | null> {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let text = ''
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
      text += decoder.decode(value, { stream: true })
      if (/<\/head\s*>/i.test(text)) {
        await reader.cancel().catch(() => undefined)
        return text
      }
    }
  }
  return text + decoder.decode()
}
