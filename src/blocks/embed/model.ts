import * as z from 'zod/mini'

export const EMBED_MIN_HEIGHT = 200
export const EMBED_MAX_HEIGHT = 900

export function clampEmbedHeight(height: number): number {
  if (!Number.isFinite(height)) return 400
  return Math.round(Math.min(EMBED_MAX_HEIGHT, Math.max(EMBED_MIN_HEIGHT, height)))
}

/** Only a real http(s) address can be framed; anything else is refused before it is stored. */
export const isEmbeddableUrl = (value: string): boolean => {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export type EmbedProvider =
  | 'youtube'
  | 'vimeo'
  | 'figma'
  | 'loom'
  | 'google-docs'
  | 'google-sheets'
  | 'google-slides'
  | 'miro'
  | 'spotify'
  | 'codepen'
  | 'excalidraw'

export interface ResolvedEmbed {
  readonly embedUrl: string
  readonly provider: EmbedProvider | null
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
])
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'])
const FIGMA_HOSTS = new Set(['figma.com', 'www.figma.com'])
const LOOM_HOSTS = new Set(['loom.com', 'www.loom.com'])
const MIRO_HOSTS = new Set(['miro.com', 'www.miro.com'])
const CODEPEN_HOSTS = new Set(['codepen.io', 'www.codepen.io'])
const EXCALIDRAW_HOSTS = new Set(['excalidraw.com', 'www.excalidraw.com'])

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/
const VIMEO_ID = /^\d{4,15}$/
const LOOM_ID = /^[A-Za-z0-9]{16,40}$/
const GOOGLE_ID = /^[A-Za-z0-9_-]{10,100}$/
const MIRO_ID = /^[A-Za-z0-9_=+-]{5,60}$/
const SPOTIFY_KINDS = new Set(['track', 'album', 'playlist', 'episode', 'show'])
const SPOTIFY_ID = /^[A-Za-z0-9]{10,40}$/
const CODEPEN_USER = /^[A-Za-z0-9_-]{1,64}$/
const CODEPEN_ID = /^[A-Za-z0-9_-]{3,32}$/

/**
 * Converts share URLs from strictly allowlisted `https:` providers into safe embed URLs.
 * Returns `null` when the URL is not a recognized `https:` allowlisted provider share URL.
 */
export function transformProviderUrl(
  rawUrl: string,
): { readonly embedUrl: string; readonly provider: EmbedProvider } | null {
  let url: URL
  try {
    url = new URL(rawUrl.trim())
  } catch {
    return null
  }
  // Provider transforms are strictly https:-only on allowlisted hosts.
  if (url.protocol !== 'https:') return null

  const host = url.hostname.toLowerCase()
  const segments = url.pathname.split('/').filter(Boolean)

  if (YOUTUBE_HOSTS.has(host)) {
    let id: string | null = null
    if (host === 'youtu.be') {
      id = segments[0] ?? null
    } else if (url.pathname === '/watch') {
      id = url.searchParams.get('v')
    } else if ((segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live') && segments[1]) {
      id = segments[1]
    }
    if (id && YOUTUBE_ID.test(id)) {
      return {
        provider: 'youtube',
        embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`,
      }
    }
    return null
  }

  if (VIMEO_HOSTS.has(host)) {
    let id: string | null = null
    if (host === 'player.vimeo.com' && segments[0] === 'video' && segments[1]) {
      id = segments[1]
    } else if (segments.length > 0) {
      const candidate = segments[segments.length - 1]
      if (candidate && VIMEO_ID.test(candidate)) id = candidate
    }
    if (id && VIMEO_ID.test(id)) {
      return {
        provider: 'vimeo',
        embedUrl: `https://player.vimeo.com/video/${id}`,
      }
    }
    return null
  }

  if (FIGMA_HOSTS.has(host)) {
    if (segments[0] === 'embed') {
      return { provider: 'figma', embedUrl: url.toString() }
    }
    const allowedPrefix = new Set(['file', 'design', 'proto', 'board', 'deck', 'slides'])
    if (segments[0] && allowedPrefix.has(segments[0]) && segments[1]) {
      return {
        provider: 'figma',
        embedUrl: `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url.toString())}`,
      }
    }
    return null
  }

  if (LOOM_HOSTS.has(host)) {
    if ((segments[0] === 'share' || segments[0] === 'embed') && segments[1] && LOOM_ID.test(segments[1])) {
      return {
        provider: 'loom',
        embedUrl: `https://www.loom.com/embed/${segments[1]}`,
      }
    }
    return null
  }

  if (host === 'docs.google.com') {
    if (segments[0] === 'document' && segments[1] === 'd' && segments[2] && GOOGLE_ID.test(segments[2])) {
      return {
        provider: 'google-docs',
        embedUrl: `https://docs.google.com/document/d/${segments[2]}/preview`,
      }
    }
    if (segments[0] === 'spreadsheets' && segments[1] === 'd' && segments[2] && GOOGLE_ID.test(segments[2])) {
      return {
        provider: 'google-sheets',
        embedUrl: `https://docs.google.com/spreadsheets/d/${segments[2]}/preview`,
      }
    }
    if (segments[0] === 'presentation' && segments[1] === 'd' && segments[2] && GOOGLE_ID.test(segments[2])) {
      return {
        provider: 'google-slides',
        embedUrl: `https://docs.google.com/presentation/d/${segments[2]}/embed`,
      }
    }
    return null
  }

  if (MIRO_HOSTS.has(host)) {
    if (
      segments[0] === 'app' &&
      (segments[1] === 'board' || segments[1] === 'live-embed') &&
      segments[2] &&
      MIRO_ID.test(segments[2])
    ) {
      return {
        provider: 'miro',
        embedUrl: `https://miro.com/app/live-embed/${encodeURIComponent(segments[2])}/`,
      }
    }
    return null
  }

  if (host === 'open.spotify.com') {
    const startIdx = segments[0] === 'embed' ? 1 : 0
    const kind = segments[startIdx]
    const id = segments[startIdx + 1]
    if (kind && SPOTIFY_KINDS.has(kind) && id && SPOTIFY_ID.test(id)) {
      return {
        provider: 'spotify',
        embedUrl: `https://open.spotify.com/embed/${kind}/${id}`,
      }
    }
    return null
  }

  if (CODEPEN_HOSTS.has(host)) {
    const user = segments[0]
    const mode = segments[1]
    const id = segments[2]
    if (
      user &&
      CODEPEN_USER.test(user) &&
      (mode === 'pen' || mode === 'embed' || mode === 'details' || mode === 'full') &&
      id &&
      CODEPEN_ID.test(id)
    ) {
      return {
        provider: 'codepen',
        embedUrl: `https://codepen.io/${user}/embed/${id}?default-tab=result`,
      }
    }
    return null
  }

  if (EXCALIDRAW_HOSTS.has(host)) {
    const out = new URL(url.toString())
    out.hostname = 'excalidraw.com'
    out.searchParams.set('embed', 'true')
    return {
      provider: 'excalidraw',
      embedUrl: out.toString(),
    }
  }

  return null
}

/** Resolves any embeddable URL into its iframe `src` and matched provider (if any). */
export function resolveEmbedUrl(rawUrl: string): ResolvedEmbed {
  const trimmed = rawUrl.trim()
  const transformed = transformProviderUrl(trimmed)
  if (transformed) return transformed
  return { embedUrl: trimmed, provider: null }
}

export const embedSchema = z.object({
  url: z.string().check(
    z.maxLength(2048),
    z.refine((v) => v === '' || isEmbeddableUrl(v), {
      message: 'Embed URL must be empty or an http(s) address.',
    }),
  ),
  height: z.optional(z.number().check(z.minimum(EMBED_MIN_HEIGHT), z.maximum(EMBED_MAX_HEIGHT))),
})

export type EmbedProps = z.infer<typeof embedSchema>

export const embedTemplate = (): EmbedProps => ({ url: '' })
