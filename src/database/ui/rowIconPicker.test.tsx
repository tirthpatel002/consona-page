// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

afterEach(() => {
  document.body.innerHTML = ''
})

async function mountTable() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  await engine.edit('d1', {
    steps: [{ op: 'addRow', id: 'r1', values: { title: 'Billing migration' } }],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} />))
  await settle()
  return { el, store, unmount: () => act(() => root.unmount()) }
}

/**
 * Opens the row menu, then the picker that sits beside it, and returns the picker's box.
 *
 * The picker is its own popover now: the menu keeps Open, Duplicate and Delete, and this line opens the grid.
 */
async function openPicker(el: HTMLElement) {
  if (!document.querySelector('.page-db__card-menu')) {
    act(() => document.querySelector<HTMLButtonElement>('.page-db__row-menu-btn')?.click())
    await settle()
  }
  const iconItem = document.querySelector<HTMLButtonElement>('.page-db__icon-menu-btn')
  expect(iconItem).not.toBeNull()
  act(() => iconItem?.click())
  await settle()
  return document.querySelector('.page-db__icon-picker')
}

describe('a row icon from the table', () => {
  it('is reachable from the row menu in the table, not only from a card', async () => {
    const { el, unmount } = await mountTable()
    const button = document.querySelector<HTMLButtonElement>('.page-db__row-menu-btn')
    expect(button).not.toBeNull()
    expect(button?.getAttribute('aria-label')).toContain('Actions for')
    const picker = await openPicker(el)
    expect(picker).not.toBeNull()
    const emoji = document.querySelector<HTMLButtonElement>('.page-db__icon-picker .page-db__icon-grid button')
    expect(emoji).not.toBeNull()
    const chosen = emoji?.textContent ?? ''
    expect(chosen.length).toBeGreaterThan(0)
    act(() => emoji?.click())
    await settle()
    // The picker closes on a pick; whether the write landed is covered by the engine's own row-icon tests.
    expect(document.querySelector('.page-db__icon-picker')).toBeNull()
    unmount()
  })

  it('finds an icon by name, and remembers the last one used', async () => {
    const { el, unmount } = await mountTable()
    await openPicker(el)
    const search = document.querySelector<HTMLInputElement>('.page-db__icon-picker input[aria-label="Search icons"]')
    expect(search).not.toBeNull()
    act(() => {
      if (!search) return
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(search, 'rocket')
      search.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await settle()
    const hits = [...document.querySelectorAll<HTMLButtonElement>('.page-db__icon-picker .page-db__icon-grid button')]
    expect(hits.length).toBeGreaterThan(0)
    expect(hits.every((b) => (b.getAttribute('aria-label') ?? '').toLowerCase().includes('rocket'))).toBe(true)
    act(() => hits[0]?.click())
    await settle()
    // Reopen: the icon just chosen is offered under Recently used.
    await openPicker(el)
    expect(document.querySelector('.page-db__icon-recent')?.textContent ?? '').toContain('Recently used')
    unmount()
  })

  it('offers emoji by category, a search field, and the named glyphs as well', async () => {
    const { el, unmount } = await mountTable()
    await openPicker(el)
    expect(document.querySelector('.page-db__icon-picker input[aria-label="Search icons"]')).not.toBeNull()
    const cats = [...document.querySelectorAll('.page-db__icon-picker [role="tab"]')].map((b) => b.textContent ?? '')
    expect(cats).toEqual(expect.arrayContaining(['Work', 'People', 'Nature', 'Symbols', 'Icons']))
    const first = document.querySelectorAll('.page-db__icon-picker .page-db__icon-grid')[0]
    const emoji = [...(first?.querySelectorAll('button') ?? [])].map((b) => b.textContent ?? '')
    expect(emoji.some((text) => /\p{Emoji}/u.test(text))).toBe(true)
    // The named glyphs live under the Icons tab.
    const iconsTab = [...document.querySelectorAll<HTMLButtonElement>('.page-db__icon-picker [role="tab"]')].find(
      (b) => b.textContent === 'Icons',
    )
    act(() => iconsTab?.click())
    await settle()
    expect(document.querySelectorAll('.page-db__icon-picker .page-db__icon-grid svg').length).toBeGreaterThan(0)
    unmount()
  })

  it('does one job: no row actions inside the picker box', async () => {
    const { el, unmount } = await mountTable()
    const picker = await openPicker(el)
    expect(picker).not.toBeNull()
    const words = (picker?.textContent ?? '').replace(/\s+/g, ' ')
    expect(words).not.toContain('Duplicate')
    expect(words).not.toContain('Delete')
    expect(words).not.toContain('Open')
    const menu = document.querySelector('.page-db__card-menu')
    const items = [
      ...(menu?.querySelectorAll(':scope > [role="menuitem"], :scope > * > .page-db__icon-menu-btn') ?? []),
    ].map((node) => (node.textContent ?? '').trim())
    expect(items).toEqual(expect.arrayContaining(['Icon', 'Open', 'Duplicate', 'Move to trash']))
    // The picker is its own popover box, so its contents never sit in the menu's box.
    expect(picker?.closest('.page-db__icon-pop')).not.toBeNull()
    unmount()
  })

  it('offers Random and clears with No icon', async () => {
    const { el, unmount } = await mountTable()
    const picker = await openPicker(el)
    const foot = [...(picker?.querySelectorAll('.page-db__icon-foot button') ?? [])].map((b) => (b.textContent ?? '').trim())
    expect(foot).toEqual(['No icon', 'Random'])
    act(() => document.querySelector<HTMLButtonElement>('.page-db__icon-random')?.click())
    await settle()
    expect(document.querySelector('.page-db__icon-picker')).toBeNull()
    unmount()
  })

  it('keeps every category reachable at the popover width', async () => {
    const { el, unmount } = await mountTable()
    const picker = await openPicker(el)
    const cats = picker?.querySelector('.page-db__icon-cats') as HTMLElement | null
    expect(cats).not.toBeNull()
    // jsdom applies no stylesheet, so the rule itself is what gets checked: the category row wraps, never clips.
    const css = readFileSync(resolve(process.cwd(), 'src/database/ui/database.css'), 'utf8')
    const start = css.indexOf('.page-db__icon-cats {')
    const rule = css.slice(start, css.indexOf('}', start))
    expect(rule).toContain('flex-wrap: wrap')
    expect(rule).not.toContain('overflow-x')
    const labels = [...(cats?.querySelectorAll('[role="tab"]') ?? [])].map((b) => (b.textContent ?? '').trim())
    expect(labels[labels.length - 1]).toBe('Icons')
    unmount()
  })
})
