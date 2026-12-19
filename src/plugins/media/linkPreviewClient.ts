/**
 * What the bookmark card asks the server for. The fetch lives on the server so a page is read once,
 * the network never sees the reader, and a refusal is decided where it can be enforced.
 */
export interface LinkPreviewData {
  readonly url: string
  readonly title?: string
  readonly description?: string
  readonly icon?: string
  readonly image?: string
  readonly siteName?: string
}

export const LINK_PREVIEW_ROUTE = '/api/link-preview'

/** Icons and images come through the same guarded route, so the browser never reaches the site itself. */
export const LINK_PREVIEW_IMAGE_ROUTE = '/api/link-preview/image'

export function proxyImage(url: string, route: string = LINK_PREVIEW_IMAGE_ROUTE): string {
  if (!url) return ''
  return `${route}?url=${encodeURIComponent(url)}`
}

export interface PreviewAnswer {
  readonly ok: boolean
  readonly url: string
  readonly title?: string
  readonly description?: string
  readonly icon?: string
  readonly image?: string
  readonly siteName?: string
  readonly reason?: string
}

/** Asks the server for a page's preview. A failure is not an error: the card falls back to the domain. */
export async function requestLinkPreview(
  url: string,
  options: { readonly fetchImpl?: typeof fetch; readonly route?: string; readonly timeoutMs?: number } = {},
): Promise<PreviewAnswer> {
  const doFetch = options.fetchImpl ?? fetch
  const route = options.route ?? LINK_PREVIEW_ROUTE
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000)
  try {
    const response = await doFetch(`${route}?url=${encodeURIComponent(url)}`, { signal: controller.signal })
    if (!response.ok) return { ok: false, url, reason: 'http' }
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null) return { ok: false, url, reason: 'shape' }
    const answer = body as PreviewAnswer
    if (answer.ok !== true)
      return { ok: false, url, reason: typeof answer.reason === 'string' ? answer.reason : 'unknown' }
    return { ...answer, url: typeof answer.url === 'string' ? answer.url : url }
  } catch {
    return { ok: false, url, reason: 'network' }
  } finally {
    clearTimeout(timer)
  }
}

/** The attrs a bookmark card carries once the server has answered, or an empty set to stay on the domain. */
export function previewAttrs(answer: PreviewAnswer): {
  name?: string
  description?: string
  icon?: string
  image?: string
} {
  if (!answer.ok) return {}
  return {
    ...(answer.title ? { name: answer.title } : {}),
    ...(answer.description ? { description: answer.description } : {}),
    ...(answer.icon ? { icon: answer.icon } : {}),
    ...(answer.image ? { image: answer.image } : {}),
  }
}
