import {
  APPEARANCE_STORAGE_KEY,
  normalizeAppearance,
  setAppearance,
  watchAppearance,
  type AppearanceSetting,
  type ResolvedTheme,
} from '../src/editor/core/theme/appearance'

/** The workspace's appearance setting, kept in this browser next to the page list, not inside a page. */
export const appearanceStorage = {
  read: (): string | null => {
    try {
      return localStorage.getItem(APPEARANCE_STORAGE_KEY)
    } catch {
      return null
    }
  },
  write: (value: string): void => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, value)
  },
}

const darkMedia = (): MediaQueryList | null =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null

/** Applies the saved theme now and keeps it applied (following the OS live while the setting is `system`). */
export function startAppearance(onChange?: (theme: ResolvedTheme) => void): () => void {
  return watchAppearance(
    { storage: appearanceStorage, root: document.documentElement, media: darkMedia() },
    onChange,
  )
}

export function currentAppearance(): AppearanceSetting {
  return normalizeAppearance(appearanceStorage.read())
}

export function chooseAppearance(setting: AppearanceSetting): ResolvedTheme {
  return setAppearance(appearanceStorage, document.documentElement, darkMedia(), setting)
}
