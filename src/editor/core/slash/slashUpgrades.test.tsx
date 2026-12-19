// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { filterSlashItems } from './filterSlashItems'
import {
  clearSlashRecents,
  getSlashRecents,
  recordSlashRecent,
  SLASH_RECENT_GROUP,
  withRecentSlashItems,
} from './recents'
import { SlashMenu } from './SlashMenu'
import { SlashStore } from './slashStore'
import type { SlashItem } from './types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeItem = (id: string, title: string, extra: Partial<SlashItem> = {}): SlashItem => ({
  id,
  title,
  group: 'Blocks',
  run: () => undefined,
  ...extra,
})

afterEach(() => {
  clearSlashRecents()
  document.body.innerHTML = ''
})

describe('slash menu fuzzy matching', () => {
  const items = [
    makeItem('h1', 'Heading 1', { group: 'Text', keywords: ['title', 'h1'] }),
    makeItem('bullet', 'Bullet list', { group: 'Lists', keywords: ['ul', 'unordered'] }),
    makeItem('callout', 'Callout', { group: 'Blocks', keywords: ['note', 'alert'] }),
    makeItem('table', 'Data table', { group: 'Blocks', keywords: ['grid', 'spreadsheet'] }),
    makeItem('toc', 'Table of contents', { group: 'Blocks', keywords: ['outline'] }),
  ]

  it('supports subsequence and word-initial acronym matching', () => {
    expect(filterSlashItems(items, 'tbl').map((i) => i.id)).toContain('table')
    expect(filterSlashItems(items, 'clt').map((i) => i.id)).toContain('callout')
    expect(filterSlashItems(items, 'bl').map((i) => i.id)).toContain('bullet')
    expect(filterSlashItems(items, 'tc').map((i) => i.id)).toContain('toc')
  })

  it('tolerates common typing transpositions and single-character typos', () => {
    expect(filterSlashItems(items, 'tabke').map((i) => i.id)).toContain('table')
    expect(filterSlashItems(items, 'haeding').map((i) => i.id)).toContain('h1')
    expect(filterSlashItems(items, 'calout').map((i) => i.id)).toContain('callout')
    expect(filterSlashItems(items, 'zzzzz')).toEqual([])
  })
})

describe('slash menu recents', () => {
  const items = [
    makeItem('a', 'Alpha'),
    makeItem('b', 'Beta'),
    makeItem('c', 'Gamma'),
    makeItem('d', 'Delta'),
    makeItem('e', 'Epsilon'),
  ]

  it('keeps top 4 MRU items and prepends Recent group only when query is empty', () => {
    recordSlashRecent('a')
    recordSlashRecent('b')
    recordSlashRecent('c')
    recordSlashRecent('d')
    recordSlashRecent('e')
    recordSlashRecent('b') // moves 'b' back to most recent

    expect(getSlashRecents()).toEqual(['b', 'e', 'd', 'c'])

    const withRecents = withRecentSlashItems(items, '')
    expect(withRecents.slice(0, 4).map((i) => [i.group, i.id])).toEqual([
      [SLASH_RECENT_GROUP, 'b'],
      [SLASH_RECENT_GROUP, 'e'],
      [SLASH_RECENT_GROUP, 'd'],
      [SLASH_RECENT_GROUP, 'c'],
    ])
    expect(withRecents.length).toBe(4 + items.length)

    // Filtering hides the Recent section.
    const filtered = withRecentSlashItems(items.slice(0, 1), 'alpha')
    expect(filtered.every((i) => i.group !== SLASH_RECENT_GROUP)).toBe(true)
  })
})

describe('SlashMenu rendering', () => {
  it('renders custom icons, fallback glyphs, shortcut badges, and Recent group header', () => {
    const store = new SlashStore()
    const custom = makeItem('custom', 'Callout', {
      group: 'Recent',
      icon: <span data-testid="custom-icon">★</span>,
      shortcut: '⌘⌥C',
      description: 'Highlighted note',
    })
    const fallback = makeItem('plain', 'Divider', { group: 'Blocks' })

    store.show([custom, fallback], new DOMRect(20, 40, 0, 18), () => undefined)
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<SlashMenu store={store} />))

    expect(document.querySelector('[data-testid="custom-icon"]')?.textContent).toBe('★')
    expect(document.querySelector('.page-slash-menu__shortcut')?.textContent).toBe('⌘⌥C')
    const groups = [...document.querySelectorAll('.page-slash-menu__group')].map((g) => g.textContent)
    expect(groups).toEqual(['Recent', 'Blocks'])
    // Both items have icon slots.
    expect(document.querySelectorAll('.page-slash-menu__icon')).toHaveLength(2)

    act(() => root.unmount())
  })
})
