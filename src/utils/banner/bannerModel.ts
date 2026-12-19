import { isSafeMediaSource, type IconName } from '../../editor/core'

export interface BannerPoint {
  readonly x: number
  readonly y: number
}

export type BannerFill =
  | { readonly type: 'image'; readonly value: string; readonly position?: BannerPoint; readonly zoom?: number }
  | { readonly type: 'gradient'; readonly value: string }
  | { readonly type: 'color'; readonly value: string }

export interface BannerRecord {
  readonly banner: BannerFill | null
  readonly hidden: boolean
  readonly emoji: string | null
  readonly icon: string | null
}

/** Optional persistence hook for banner & icon metadata (falls back to localStorage when unset). */
export interface PageBannerStore {
  load(documentId: string): BannerRecord
  save(documentId: string, record: BannerRecord): void
}

export const BANNER_ICON_PREFIX = 'icon:'

export const BANNER_ICON_CHOICES: readonly { readonly name: IconName; readonly label: string }[] = [
  { name: 'file-text', label: 'Document' },
  { name: 'book-open', label: 'Book' },
  { name: 'folder', label: 'Folder' },
  { name: 'rocket', label: 'Rocket' },
  { name: 'star', label: 'Star' },
  { name: 'heart', label: 'Heart' },
  { name: 'zap', label: 'Lightning' },
  { name: 'compass', label: 'Compass' },
  { name: 'terminal', label: 'Terminal' },
  { name: 'database', label: 'Database' },
  { name: 'layers', label: 'Layers' },
  { name: 'target', label: 'Target' },
  { name: 'bookmark', label: 'Bookmark' },
  { name: 'sparkles', label: 'Sparkles' },
  { name: 'calendar', label: 'Calendar' },
  { name: 'presentation', label: 'Slides' },
]

const ICON_SET: ReadonlySet<string> = new Set(BANNER_ICON_CHOICES.map((choice) => choice.name))

/** Extracts the built-in Lucide icon name from a stored `icon:<name>` value, or null. */
export function parseBuiltinBannerIcon(value: string | null): IconName | null {
  if (!value || !value.startsWith(BANNER_ICON_PREFIX)) return null
  const name = value.slice(BANNER_ICON_PREFIX.length)
  return ICON_SET.has(name) ? (name as IconName) : null
}

/** Validates a custom image icon URL (allows http/https/safe raster data image URLs, blocks javascript:/svg/unsafe schemes). */
export function isSafeBannerIconUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (trimmed.startsWith(BANNER_ICON_PREFIX)) return parseBuiltinBannerIcon(trimmed) !== null
  return isSafeMediaSource('image', trimmed)
}

let activeBannerStore: PageBannerStore | null = null

/** Registers an optional custom store for page banners/icons; returns cleanup restoring the previous store. */
export function setBannerStore(store: PageBannerStore | null): () => void {
  const previous = activeBannerStore
  activeBannerStore = store
  return () => {
    if (activeBannerStore === store) activeBannerStore = previous
  }
}

export function getBannerStore(): PageBannerStore | null {
  return activeBannerStore
}

export const DEFAULT_BANNER_POSITION: BannerPoint = { x: 0, y: 50 }
export const DEFAULT_BANNER_ZOOM = 1
export const MIN_BANNER_ZOOM = 0.2
export const MAX_BANNER_ZOOM = 2
export const MIN_BANNER_WIDTH = 50
export const EMPTY_BANNER: BannerRecord = { banner: null, hidden: false, emoji: null, icon: null }

/** Cover width as a percentage of the header. Zooming in shrinks the painted area, matching the source banner. */
export const effectiveBannerWidth = (zoom: number): number => Math.max(MIN_BANNER_WIDTH, 100 / zoom)

export const clampPercent = (value: number): number => Math.max(0, Math.min(100, value))

export const clampZoom = (zoom: number): number => Math.max(MIN_BANNER_ZOOM, Math.min(MAX_BANNER_ZOOM, zoom))

/** Perceived brightness, 0–255. Text flips at 128, the same threshold as the source banner. */
export const textColorForBrightness = (brightness: number): '#000000' | '#FFFFFF' =>
  brightness > 128 ? '#000000' : '#FFFFFF'

/** First #rrggbb in a solid colour or a gradient string. */
export const brightnessOfHex = (value: string): number | null => {
  const match = /#[0-9a-fA-F]{6}/.exec(value)
  if (!match) return null
  const hex = match[0]
  const r = Number.parseInt(hex.slice(1, 3), 16)
  const g = Number.parseInt(hex.slice(3, 5), 16)
  const b = Number.parseInt(hex.slice(5, 7), 16)
  return (r * 299 + g * 587 + b * 114) / 1000
}

const isPoint = (value: unknown): value is BannerPoint => {
  if (typeof value !== 'object' || value === null) return false
  const point = value as { x?: unknown; y?: unknown }
  return typeof point.x === 'number' && typeof point.y === 'number'
}

const parseFill = (value: unknown): BannerFill | null => {
  if (typeof value !== 'object' || value === null) return null
  const fill = value as { type?: unknown; value?: unknown; position?: unknown; zoom?: unknown }
  if (typeof fill.value !== 'string' || fill.value.length === 0) return null
  if (fill.type === 'image') {
    return {
      type: 'image',
      value: fill.value,
      ...(isPoint(fill.position) ? { position: fill.position } : {}),
      ...(typeof fill.zoom === 'number' ? { zoom: fill.zoom } : {}),
    }
  }
  if (fill.type === 'gradient' || fill.type === 'color') return { type: fill.type, value: fill.value }
  return null
}

export const parseBannerRecord = (raw: string | null): BannerRecord => {
  if (!raw) return EMPTY_BANNER
  try {
    const parsed = JSON.parse(raw) as { banner?: unknown; hidden?: unknown; emoji?: unknown; icon?: unknown }
    return {
      banner: parseFill(parsed.banner),
      hidden: parsed.hidden === true,
      emoji: typeof parsed.emoji === 'string' && parsed.emoji.length > 0 ? parsed.emoji : null,
      icon: typeof parsed.icon === 'string' && parsed.icon.length > 0 ? parsed.icon : null,
    }
  } catch {
    return EMPTY_BANNER
  }
}

export const bannerStorageKey = (documentId: string): string => `page:banner:${documentId}`

export const loadBannerRecord = (documentId: string, store?: PageBannerStore): BannerRecord => {
  const target = store ?? activeBannerStore
  if (target) {
    try {
      return target.load(documentId)
    } catch {
      return EMPTY_BANNER
    }
  }
  try {
    return parseBannerRecord(localStorage.getItem(bannerStorageKey(documentId)))
  } catch {
    return EMPTY_BANNER
  }
}

export const saveBannerRecord = (documentId: string, record: BannerRecord, store?: PageBannerStore): void => {
  const target = store ?? activeBannerStore
  if (target) {
    try {
      target.save(documentId, record)
    } catch {
      // Custom store failure leaves in-memory state intact.
    }
    notifyBannerChange(documentId)
    return
  }
  try {
    localStorage.setItem(bannerStorageKey(documentId), JSON.stringify(record))
  } catch {
    // Private mode and quota failures leave the in-memory banner in place.
  }
  notifyBannerChange(documentId)
}

/**
 * The cover and icon controls sit in the page, above the title, while the cover itself is drawn by the chrome above
 * it. One signal keeps the two in step without threading state through the editor.
 */
export const bannerChangeEvent = (documentId: string): string => `page-banner:changed:${documentId}`

export const notifyBannerChange = (documentId: string): void => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(bannerChangeEvent(documentId)))
}

export const onBannerChange = (documentId: string, listener: () => void): (() => void) => {
  if (typeof window === 'undefined') return () => {}
  const event = bannerChangeEvent(documentId)
  window.addEventListener(event, listener)
  return () => {
    window.removeEventListener(event, listener)
  }
}
