// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  applyTheme,
  APPEARANCE_STORAGE_KEY,
  normalizeAppearance,
  readAppearance,
  resolveTheme,
  setAppearance,
  watchAppearance,
  writeAppearance,
} from './appearance'

const memoryStorage = (initial: string | null = null) => {
  let value = initial
  return {
    read: () => value,
    write: (next: string) => {
      value = next
    },
    current: () => value,
  }
}

const fakeRoot = () => {
  const attrs = new Map<string, string>()
  return {
    setAttribute: (name: string, value: string) => {
      attrs.set(name, value)
    },
    theme: () => attrs.get('data-theme'),
  }
}

interface FakeMedia {
  matches: boolean
  addEventListener: (type: 'change', listener: () => void) => void
  removeEventListener: (type: 'change', listener: () => void) => void
  emit: (next: boolean) => void
  listeners: Set<() => void>
}

const fakeMedia = (initial: boolean): FakeMedia => {
  const listeners = new Set<() => void>()
  const media: FakeMedia = {
    matches: initial,
    addEventListener: (_type, listener) => {
      listeners.add(listener)
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener)
    },
    emit: (next) => {
      media.matches = next
      listeners.forEach((listener) => listener())
    },
    listeners,
  }
  return media
}

describe('appearance', () => {
  it('resolves light, dark and system against the OS preference', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('reads a damaged or missing value as the default instead of guessing', () => {
    expect(normalizeAppearance('dark')).toBe('dark')
    expect(normalizeAppearance('purple')).toBe('system')
    expect(normalizeAppearance(null)).toBe('system')
    expect(normalizeAppearance(7)).toBe('system')
  })

  it('round-trips the setting through storage', () => {
    const storage = memoryStorage()
    writeAppearance(storage, 'dark')
    expect(storage.current()).toBe('dark')
    expect(readAppearance(storage)).toBe('dark')
  })

  it('reads as the default when storage throws', () => {
    const broken = {
      read: () => {
        throw new Error('blocked')
      },
      write: () => {
        throw new Error('blocked')
      },
    }
    expect(readAppearance(broken)).toBe('system')
    expect(() => {
      writeAppearance(broken, 'dark')
    }).not.toThrow()
  })

  it('puts the resolved theme on the root element', () => {
    const root = fakeRoot()
    applyTheme(root, 'dark')
    expect(root.theme()).toBe('dark')
  })

  it('follows the OS live while the setting is system, and stops when told to', () => {
    const root = fakeRoot()
    const media = fakeMedia(false)
    const storage = memoryStorage('system')
    const stop = watchAppearance({ storage, root, media: media as unknown as MediaQueryList })
    expect(root.theme()).toBe('light')
    media.emit(true)
    expect(root.theme()).toBe('dark')
    stop()
    media.emit(false)
    expect(root.theme()).toBe('dark')
    expect(media.listeners.size).toBe(0)
  })

  it('ignores the OS once a fixed setting is chosen', () => {
    const root = fakeRoot()
    const media = fakeMedia(true)
    const storage = memoryStorage('light')
    const onChange = vi.fn()
    watchAppearance({ storage, root, media: media as unknown as MediaQueryList }, onChange)
    expect(root.theme()).toBe('light')
    media.emit(false)
    expect(root.theme()).toBe('light')
    expect(onChange).toHaveBeenCalledWith('light')
  })

  it('applies a new setting immediately and keeps it', () => {
    const root = fakeRoot()
    const media = fakeMedia(false)
    const storage = memoryStorage()
    expect(setAppearance(storage, root, media as unknown as MediaQueryList, 'dark')).toBe('dark')
    expect(root.theme()).toBe('dark')
    expect(storage.current()).toBe('dark')
    expect(APPEARANCE_STORAGE_KEY).toBe('page:appearance')
  })
})
