import { createPreviewCache, type PreviewCache } from './cache'
import { fetchPreview, type FetchPreviewOptions, type PreviewResult } from './fetchPreview'

export interface PreviewResponse {
  readonly ok: boolean
  readonly url: string
  readonly title?: string
  readonly description?: string
  readonly icon?: string
  readonly image?: string
  readonly siteName?: string
  /** Why there is no preview, when there is none. The card falls back to the domain. */
  readonly reason?: string
}

const body = (result: PreviewResult, url: string): PreviewResponse =>
  result.ok
    ? { ok: true, ...result.preview, url: result.preview.url }
    : { ok: false, url, reason: result.reason }

/**
 * The route's work, free of any framework: hand it a URL and it answers with the JSON the card reads.
 * Mount it wherever the app's backend lives; `createLinkPreviewMiddleware` shows the Node/Vite shape.
 */
export function createLinkPreviewRoute(
  options: FetchPreviewOptions & { readonly cache?: PreviewCache } = {},
) {
  const cache = options.cache ?? createPreviewCache()
  return async (rawUrl: string): Promise<PreviewResponse> => {
    const cached = cache.get(rawUrl)
    if (cached) return body(cached, rawUrl)
    const result = await fetchPreview(rawUrl, options)
    cache.set(rawUrl, result)
    return body(result, rawUrl)
  }
}

export type LinkPreviewRoute = ReturnType<typeof createLinkPreviewRoute>
