import type { PreviewResult } from './fetchPreview'

interface Entry {
  readonly result: PreviewResult
  readonly expires: number
}

/** A small TTL cache: a page is fetched once per window, and a failure is remembered briefly too. */
export function createPreviewCache(options: { readonly ttlMs?: number; readonly failureTtlMs?: number } = {}) {
  const ttlMs = options.ttlMs ?? 30 * 60 * 1000
  const failureTtlMs = options.failureTtlMs ?? 60 * 1000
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
      const found = entries.get(key(url))
      if (!found) return undefined
      if (found.expires <= now) {
        entries.delete(key(url))
        return undefined
      }
      return found.result
    },
    set(url: string, result: PreviewResult, now = Date.now()): void {
      entries.set(key(url), { result, expires: now + (result.ok ? ttlMs : failureTtlMs) })
    },
    size: () => entries.size,
    clear: () => entries.clear(),
  }
}

export type PreviewCache = ReturnType<typeof createPreviewCache>
