import { fetchImage, type FetchImageOptions, type ImageResult } from './image.ts'

interface Cached {
  readonly result: ImageResult
  readonly expires: number
  readonly bytes: number
}

/** Keeps fetched images bounded by entry count and total bytes (LRU eviction). */
export function createImageCache(
  options: {
    readonly ttlMs?: number
    readonly failureTtlMs?: number
    readonly maxEntries?: number
    readonly maxTotalBytes?: number
  } = {},
) {
  const ttlMs = options.ttlMs ?? 60 * 60 * 1000
  const failureTtlMs = options.failureTtlMs ?? 60 * 1000
  const maxEntries = Math.max(1, options.maxEntries ?? 64)
  const maxTotalBytes = Math.max(0, options.maxTotalBytes ?? 32 * 1024 * 1024)
  const entries = new Map<string, Cached>()
  let totalBytes = 0

  const remove = (url: string): void => {
    const existing = entries.get(url)
    if (!existing) return
    totalBytes -= existing.bytes
    entries.delete(url)
  }

  return {
    get(url: string, now = Date.now()): ImageResult | undefined {
      const found = entries.get(url)
      if (!found) return undefined
      if (found.expires <= now) {
        remove(url)
        return undefined
      }
      entries.delete(url)
      entries.set(url, found)
      return found.result
    },
    set(url: string, result: ImageResult, now = Date.now()): void {
      const size = result.ok ? result.bytes.byteLength : 0
      remove(url)
      if (size > maxTotalBytes) return
      entries.set(url, { result, expires: now + (result.ok ? ttlMs : failureTtlMs), bytes: size })
      totalBytes += size
      while (entries.size > maxEntries || totalBytes > maxTotalBytes) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        remove(oldest)
      }
    },
    size: () => entries.size,
    bytes: () => totalBytes,
    clear: () => {
      entries.clear()
      totalBytes = 0
    },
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
