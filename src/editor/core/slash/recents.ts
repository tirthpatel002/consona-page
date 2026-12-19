import type { SlashItem } from './types'

export const SLASH_RECENT_GROUP = 'Recent'
export const MAX_SLASH_RECENTS = 4
const STORAGE_KEY = 'page:slash:recents'

let memoryRecents: string[] = []
let hydrated = false

function readStored(): string[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as unknown
    if (!Array.isArray(raw)) return []
    return raw
      .filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
      .slice(0, MAX_SLASH_RECENTS)
  } catch {
    return []
  }
}

function writeStored(ids: readonly string[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // Private mode / quota exceeded: keep recents in memory.
  }
}

function ensureHydrated(): void {
  if (hydrated) return
  hydrated = true
  memoryRecents = readStored()
}

/** Returns up to 4 most recently inserted slash item IDs, newest first. */
export function getSlashRecents(): readonly string[] {
  ensureHydrated()
  return memoryRecents
}

/** Records a slash item insertion in memory and localStorage (MRU, capped at 4). */
export function recordSlashRecent(id: string): void {
  if (!id) return
  ensureHydrated()
  memoryRecents = [id, ...memoryRecents.filter((existing) => existing !== id)].slice(0, MAX_SLASH_RECENTS)
  writeStored(memoryRecents)
}

/** Clears recent slash items (useful for tests or resetting preferences). */
export function clearSlashRecents(): void {
  hydrated = true
  memoryRecents = []
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Ignore storage errors.
    }
  }
}

/**
 * When no query is typed, prepends a "Recent" section containing up to 4 recently used slash items
 * that exist in `items`. When filtering with a query, returns `items` unchanged.
 */
export function withRecentSlashItems(items: readonly SlashItem[], query: string): SlashItem[] {
  if (query.trim() !== '') return [...items]
  const recentIds = getSlashRecents()
  if (recentIds.length === 0) return [...items]
  const byId = new Map(items.map((item) => [item.id, item]))
  const recents: SlashItem[] = []
  for (const id of recentIds) {
    const found = byId.get(id)
    if (found) recents.push({ ...found, group: SLASH_RECENT_GROUP })
    if (recents.length >= MAX_SLASH_RECENTS) break
  }
  return recents.length > 0 ? [...recents, ...items] : [...items]
}
