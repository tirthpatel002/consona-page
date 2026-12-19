/** What a link preview carries. Every field but `url` and `siteName` is optional. */
export interface LinkPreview {
  readonly url: string
  readonly title?: string
  readonly description?: string
  readonly icon?: string
  readonly image?: string
  readonly siteName?: string
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/** Turns the entities a title or description actually carries into their characters. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16)
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10)
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    return ENTITIES[body.toLowerCase()] ?? match
  })
}

const collapse = (text: string): string => decodeEntities(text).replace(/\s+/g, ' ').trim()

const ATTR = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const match of tag.matchAll(ATTR)) {
    const name = match[1]?.toLowerCase()
    if (!name) continue
    out[name] = match[3] ?? match[4] ?? match[5] ?? ''
  }
  return out
}

const metaTags = (html: string): Record<string, string>[] =>
  [...html.matchAll(/<meta\b[^>]*>/gi)].map((match) => attributes(match[0]))

/** The first meta tag whose property or name matches, by content. */
function metaContent(tags: readonly Record<string, string>[], keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const found = tags.find((tag) => (tag['property'] ?? tag['name'] ?? '').toLowerCase() === key)
    const content = found?.['content']
    if (content && collapse(content)) return collapse(content)
  }
  return undefined
}

function absolute(value: string | undefined, base: string): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value, base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : undefined
  } catch {
    return undefined
  }
}

const clip = (text: string | undefined, limit: number): string | undefined => {
  if (!text) return undefined
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text
}

/**
 * Reads a page's preview from its HTML: Open Graph first, then the plain tags any page has.
 * Relative icon and image URLs are resolved against the page's final URL.
 */
export function parseLinkPreview(html: string, finalUrl: string): LinkPreview {
  const tags = metaTags(html)
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]
  const siteName =
    metaContent(tags, ['og:site_name', 'application-name']) ??
    (() => {
      try {
        return new URL(finalUrl).hostname.replace(/^www\./, '')
      } catch {
        return undefined
      }
    })()
  const title = clip(
    metaContent(tags, ['og:title', 'twitter:title']) ?? (titleTag ? collapse(titleTag) : undefined),
    200,
  )
  const description = clip(metaContent(tags, ['og:description', 'twitter:description', 'description']), 300)
  const image = absolute(metaContent(tags, ['og:image', 'og:image:url', 'twitter:image']), finalUrl)
  const linkIcon = /<link\b[^>]*>/gi
  let icon: string | undefined
  for (const match of html.matchAll(linkIcon)) {
    const attrs = attributes(match[0])
    const rel = (attrs['rel'] ?? '').toLowerCase()
    if (rel.includes('icon')) {
      icon = absolute(attrs['href'], finalUrl)
      if (icon) break
    }
  }
  icon ??= absolute('/favicon.ico', finalUrl)

  return {
    url: finalUrl,
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(icon ? { icon } : {}),
    ...(image ? { image } : {}),
    ...(siteName ? { siteName } : {}),
  }
}
