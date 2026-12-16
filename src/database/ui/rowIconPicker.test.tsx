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

  it('offers emoji first and named glyphs as well', async () => {
    const { el, unmount } = await mountTable()
    act(() => el.querySelector<HTMLButtonElement>('.page-db__row-menu-btn')?.click())
    const grids = document.querySelectorAll('.page-db__icon-picker .page-db__icon-grid')
    expect(grids.length).toBe(2)
    const emoji = [...(grids[0]?.querySelectorAll('button') ?? [])].map((b) => b.textContent ?? '')
    expect(emoji.some((text) => /\p{Emoji}/u.test(text))).toBe(true)
    const glyphs = grids[1]?.querySelectorAll('svg').length ?? 0
    expect(glyphs).toBeGreaterThan(0)
    unmount()
  })
})
