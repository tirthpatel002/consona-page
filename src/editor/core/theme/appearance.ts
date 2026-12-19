/**
 * Appearance: light, dark, or follow the system. The setting is a workspace preference (one value for the whole
 * app, not per page), stored as a plain string, and it resolves to a theme that is applied as `data-theme` on the
 * root element. Every surface reads its colours from tokens that have a dark value (styles/tokens.css), so a theme
 * swap is a token swap: no filters, no inverted images, no opacity tricks.
 */
export type AppearanceSetting = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const APPEARANCE_STORAGE_KEY = 'page:appearance'
export const DEFAULT_APPEARANCE: AppearanceSetting = 'system'

/** Anything that is not a valid setting reads as the default, so a damaged value never leaves the app unstyled. */
export function normalizeAppearance(raw: unknown): AppearanceSetting {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : DEFAULT_APPEARANCE
}

/** The theme a setting produces right now, given what the system currently prefers. */
export function resolveTheme(setting: AppearanceSetting, prefersDark: boolean): ResolvedTheme {
  if (setting === 'system') return prefersDark ? 'dark' : 'light'
  return setting
}

export interface AppearanceStorage {
  read(): string | null
  write(value: string): void
}

/** The workspace's saved setting. Storage failures read as the default rather than breaking the app. */
export function readAppearance(storage: AppearanceStorage): AppearanceSetting {
  try {
    return normalizeAppearance(storage.read())
  } catch {
    return DEFAULT_APPEARANCE
  }
}

export function writeAppearance(storage: AppearanceStorage, setting: AppearanceSetting): void {
  try {
    storage.write(setting)
  } catch {
    // A browser that refuses the write keeps the setting for this session only; the theme still applies.
  }
}

/** Puts the resolved theme on the root element, which is what the dark token block keys off. */
export function applyTheme(root: { setAttribute(name: string, value: string): void }, theme: ResolvedTheme): void {
  root.setAttribute('data-theme', theme)
}

export interface WatchOptions {
  readonly storage: AppearanceStorage
  readonly root: { setAttribute(name: string, value: string): void }
  /** The system preference list, or null where the browser has none. */
  readonly media: MediaQueryList | null
}

/**
 * Applies the saved setting now and keeps it applied: the theme follows the OS live while the setting is
 * `system`, and every change writes through `onChange`. Returns a stop function.
 */
export function watchAppearance(options: WatchOptions, onChange?: (theme: ResolvedTheme) => void): () => void {
  const { storage, root, media } = options
  const setting = readAppearance(storage)
  const apply = () => {
    const theme = resolveTheme(setting, media?.matches ?? false)
    applyTheme(root, theme)
    onChange?.(theme)
  }
  const onSystem = () => {
    if (setting === 'system') apply()
  }
  media?.addEventListener('change', onSystem)
  apply()
  return () => {
    media?.removeEventListener('change', onSystem)
  }
}

/** Reads the current setting (for a control) and changes it, applying the result immediately. */
export function setAppearance(
  storage: AppearanceStorage,
  root: { setAttribute(name: string, value: string): void },
  media: MediaQueryList | null,
  setting: AppearanceSetting,
): ResolvedTheme {
  writeAppearance(storage, setting)
  const theme = resolveTheme(setting, media?.matches ?? false)
  applyTheme(root, theme)
  return theme
}
