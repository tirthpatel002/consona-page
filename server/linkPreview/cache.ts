import type { PreviewResult } from './fetchPreview.ts'

interface Entry {
  readonly result: PreviewResult
  readonly expires: number
}

/** A small bounded TTL+LRU cache: a page is fetched once per window, and a failure is remembered briefly too. */
export function createPreviewCache(
  options: { readonly ttlMs?: number; readonly failureTtlMs?: number; readonly maxEntries?: number } = {},
) {
  const ttlMs = options.ttlMs ?? 30 * 60 * 1000
  const failureTtlMs = options.failureTtlMs ?? 60 * 1000
  const maxEntries = Math.max(1, options.maxEntries ?? 200)
  const entries = new Map<string, Entry>()
  const key = (url: string) => {
    try {
      const parsed = new URL(url)
      parsed.hash = ''
      return parsed.toString()
    } catch {
      return url
    }
  }
  return {
    get(url: string, now = Date.now()): PreviewResult | undefined {
      const k = key(url)
      const found = entries.get(k)
      if (!found) return undefined
      if (found.expires <= now) {
        entries.delete(k)
        return undefined
      }
      // Refresh recency for LRU eviction.
      entries.delete(k)
      entries.set(k, found)
      return found.result
    },
    set(url: string, result: PreviewResult, now = Date.now()): void {
      const k = key(url)
      entries.delete(k)
      entries.set(k, { result, expires: now + (result.ok ? ttlMs : failureTtlMs) })
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        entries.delete(oldest)
      }
    },
    size: () => entries.size,
    clear: () => entries.clear(),
  }
}

export type PreviewCache = ReturnType<typeof createPreviewCache>
