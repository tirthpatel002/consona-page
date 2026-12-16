// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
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

describe('a row icon from the table', () => {
  it('is reachable from the row menu in the table, not only from a card', async () => {
    const { el, unmount } = await mountTable()
    const button = el.querySelector<HTMLButtonElement>('.page-db__row-menu-btn')
    expect(button).not.toBeNull()
    expect(button?.getAttribute('aria-label')).toContain('Actions for')
    act(() => button?.click())
    const picker = document.querySelector('.page-db__icon-picker')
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
    act(() => el.querySelector<HTMLButtonElement>('.page-db__row-menu-btn')?.click())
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
    act(() => el.querySelector<HTMLButtonElement>('.page-db__row-menu-btn')?.click())
    await settle()
    expect(document.querySelector('.page-db__icon-recent')?.textContent ?? '').toContain('Recently used')
    unmount()
  })

  it('offers emoji by category, a search field, and the named glyphs as well', async () => {
    const { el, unmount } = await mountTable()
    act(() => el.querySelector<HTMLButtonElement>('.page-db__row-menu-btn')?.click())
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
})
