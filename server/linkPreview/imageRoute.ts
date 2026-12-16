import { fetchImage, type FetchImageOptions, type ImageResult } from './image'

interface Cached {
  readonly result: ImageResult
  readonly expires: number
}

/** Keeps a fetched image for a while: a card may re-render many times for one page. */
export function createImageCache(options: { readonly ttlMs?: number; readonly failureTtlMs?: number } = {}) {
  const ttlMs = options.ttlMs ?? 60 * 60 * 1000
  const failureTtlMs = options.failureTtlMs ?? 60 * 1000
  const entries = new Map<string, Cached>()
  return {
    get(url: string, now = Date.now()): ImageResult | undefined {
      const found = entries.get(url)
      if (!found) return undefined
      if (found.expires <= now) {
        entries.delete(url)
        return undefined
      }
      return found.result
    },
    set(url: string, result: ImageResult, now = Date.now()): void {
      entries.set(url, { result, expires: now + (result.ok ? ttlMs : failureTtlMs) })
    },
    clear: () => entries.clear(),
  }
}

export type ImageCache = ReturnType<typeof createImageCache>

/** The image route's work, framework free: a URL in, bytes and a type out, or a reason. */
export function createLinkPreviewImageRoute(options: FetchImageOptions & { readonly cache?: ImageCache } = {}) {
  const cache = options.cache ?? createImageCache()
  return async (rawUrl: string): Promise<ImageResult> => {
    const cached = cache.get(rawUrl)
    if (cached) return cached
    const result = await fetchImage(rawUrl, options)
    cache.set(rawUrl, result)
    return result
  }
}
