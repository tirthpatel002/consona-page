import * as z from 'zod/mini'

export const TAB_ICONS = ['📄', '📋', '⚙️', '💡', '📊', '✅', '🚀', '🔥', '📌', '🧪', '📝', '⭐'] as const

/** One tab: stable id for keys, a short title, optional icon, plain-text body (legacy embed shape). */
export const tabItem = z.object({
  id: z.string().check(z.minLength(1)),
  title: z.string().check(z.minLength(1, 'Tab titles are required')),
  body: z.string(),
  icon: z.optional(z.string().check(z.maxLength(32))),
})

/** Persisted props. Unknown keys are stripped; an empty tab list renders a placeholder. */
export const tabsSchema = z.object({
  tabs: z.array(tabItem),
})

export type TabItem = z.infer<typeof tabItem>
export type TabsProps = z.infer<typeof tabsSchema>

export const newTabId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

const newTab = (title: string, body: string): TabItem => ({ id: newTabId(), title, body })

export const tabsTemplate = (): TabsProps => ({
  tabs: [newTab('First tab', 'Content of the first tab.'), newTab('Second tab', 'Content of the second tab.')],
})

/** A new empty tab appended after the current ones. */
export const addTab = (tabs: readonly TabItem[]): TabItem[] => [...tabs, newTab(`Tab ${tabs.length + 1}`, '')]

/** Returns a new array with the item at `fromIndex` moved to `toIndex`, or the original order if out of bounds. */
export function reorderTabs<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) {
    return [...items]
  }
  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  if (moved !== undefined) next.splice(toIndex, 0, moved)
  return next
}
