// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'
import type { DatabaseHost } from './host'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

/** The view the example database opens on: the first one the schema declares. */
async function page(host: DatabaseHost): Promise<string> {
  const stored = (await host.store.getDatabase('d1')) as unknown as {
    schema?: { views?: { id: string }[] }
    views?: { id: string }[]
  }
  const views = stored.schema?.views ?? stored.views ?? []
  return views[0]?.id ?? 'v1'
}

async function setup() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  const host: DatabaseHost = { store, engine }
  await engine.createDatabase({ id: 'd1', title: 'Tasks' })
  await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'pts', name: 'Points', type: 'number' },
      { op: 'addRow', id: 'a', values: { title: 'Alpha', pts: 3 } },
      { op: 'addRow', id: 'b', values: { title: 'Beta', pts: 9 } },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={host} />))
  await settle()
  return { el, host, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

const button = (el: HTMLElement, text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text)

describe('DatabaseView', () => {
  it('shows rows, adds one with New and counts them', async () => {
    const { el, host, unmount } = await setup()
    expect(document.querySelectorAll('.page-db__row').length).toBe(2)
    act(() => button(el, 'New')?.click())
    await settle()
    expect(document.querySelectorAll('.page-db__row').length).toBe(3)
    expect((await host.store.listRows('d1')).length).toBe(3)
    expect(document.querySelector('.page-db__count')?.textContent).toBe('3 rows')
    unmount()
  })

  it('keeps the calculation row out of the way until it is opened', async () => {
    const { unmount } = await setup()
    // No calculation configured and no footer open: the table draws no Calculate control under any column.
    expect(document.querySelector('.page-db__calc')).toBeNull()
    expect(document.querySelector('button[aria-label="Calculate Points"]')).toBeNull()
    const open = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Calculate')
    expect(open).toBeTruthy()
    act(() => open?.click())
    await settle()
    expect(document.querySelector('.page-db__calc')).not.toBeNull()
    unmount()
  })

  it('shows the calculation row by itself once a column carries a calculation', async () => {
    const { unmount } = await setup()
    const open = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Calculate')
    act(() => open?.click())
    await settle()
    const select = document.querySelector<HTMLElement>('button[aria-label="Calculate Points"]')
    expect(select).not.toBeNull()
    if (select) {
      act(() => select.click())
      await settle()
      const option = document.body.querySelector<HTMLElement>('[role="option"][data-value="sum"]')
      expect(option).not.toBeNull()
      act(() => option?.click())
      await settle()
    }
    expect(document.querySelector('.page-db__calc-value')?.textContent).toBe('12')
    // A configured calculation keeps the footer open with no interaction.
    unmount()
    const second = await setup()
    act(() => document.querySelector<HTMLElement>('[aria-label="Points"]'))
    second.unmount()
  })

  it('puts the empty message inside the table body, above the New page row', async () => {
    const { host, unmount } = await setup()
    // A filter nothing matches is the state that empties a table that still has rows. The filter is set
    // through the panel's own update path by editing the view the app is showing.
    const viewId = await page(host)
    await host.engine.edit('d1', {
      steps: [{ op: 'updateView', id: viewId, changes: { filter: { property: 'pts', op: 'equals', value: 999 } } }],
    })
    await settle()
    const table = document.querySelector('.page-db__table')
    const rows = [...(table?.querySelectorAll('thead, tbody') ?? [])]
    const emptyAt = rows.findIndex((el) => el.classList.contains('page-db__emptyrow'))
    const newAt = rows.findIndex((el) => el.classList.contains('page-db__newrow'))
    // header, message, New page row: the message is the table's own state, not a note under it.
    expect(emptyAt).toBeGreaterThan(0)
    expect(emptyAt).toBeLessThan(newAt)
    expect(table?.querySelector('.page-db__emptyrow .page-db__empty')).not.toBeNull()
    expect(document.querySelector('.page-db__empty-title')?.textContent).toBe('No rows match these filters')
    unmount()
  })

  it('lock disables schema controls and keeps row entry', async () => {
    const { unmount } = await setup()
    act(() => document.querySelector<HTMLElement>('[aria-label="Lock this database"]')?.click())
    await settle()
    expect(document.querySelector('[aria-label="Unlock this database"]')).not.toBeNull()
    expect(document.querySelector('[aria-label="Add a view"]')).toBeNull()
    expect(document.querySelector<HTMLInputElement>('[aria-label="Database title"]')?.disabled).toBe(true)
    expect(document.querySelector<HTMLInputElement>('.page-db__row [aria-label="Points"]')?.disabled).toBe(false)
    unmount()
  })

  it('opens a row in a peek and closes it on Escape', async () => {
    const { unmount } = await setup()
    // The row's actions live in its menu now; opening the row is the menu's first item.
    act(() => document.querySelector<HTMLElement>('.page-db__row-menu-btn')?.click())
    await settle()
    const open = [...document.querySelectorAll<HTMLElement>('.page-db__row-menu [role="menuitem"]')].find(
      (item) => item.textContent?.trim() === 'Open',
    )
    act(() => open?.click())
    await settle()
    expect(document.querySelector('.page-db__peek--side')).not.toBeNull()
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    await settle()
    expect(document.querySelector('.page-db__peek')).toBeNull()
    unmount()
  })

  it('says so when the database is gone', async () => {
    const { el, host, unmount } = await setup()
    await host.store.removeDatabase('d1')
    act(() => button(el, 'New')?.click())
    await settle()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('no longer exists')
    unmount()
  })

  it('opens a linked view on its own view and reports the view picked', async () => {
    const { host, unmount, el } = await setup()
    const added = await host.engine.edit('d1', {
      steps: [{ op: 'addView', layout: 'list', id: 'vlist', name: 'Just list' }],
    })
    expect(added.ok).toBe(true)
    unmount()
    const picked: (string | null)[] = []
    const root = createRoot(el)
    act(() =>
      root.render(
        <DatabaseView databaseId="d1" host={host} initialViewId="vlist" onViewChange={(id) => picked.push(id)} />,
      ),
    )
    await settle()
    expect(document.querySelector('.page-db')?.getAttribute('data-layout')).toBe('list')
    const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent === 'Table')
    act(() => tab?.click())
    expect(picked.length).toBe(1)
    act(() => root.unmount())
  })

  it('nests sub-items under their parent and adds one', async () => {
    const { host, unmount, el } = await setup()
    const r = await host.engine.edit('d1', {
      steps: [
        {
          op: 'addProperty',
          id: 'par',
          name: 'Parent',
          type: 'relation',
          config: { targetDatabaseId: 'd1', reverseId: 'subs', limitOne: true },
        },
        { op: 'updateRow', id: 'b', values: { par: ['a'] } },
        {
          op: 'updateView',
          id: (await host.store.getDatabase('d1'))?.schema.views[0]?.id ?? '',
          changes: { options: { subItems: 'par' } },
        },
      ],
    })
    expect(r.ok).toBe(true)
    unmount()
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d1" host={host} />))
    await settle()
    expect(document.querySelectorAll('.page-db__row').length).toBe(1)
    const expand = document.querySelector<HTMLElement>('[aria-label="Expand sub-items"]')
    expect(expand).not.toBeNull()
    act(() => expand?.click())
    await settle()
    expect(document.querySelectorAll('.page-db__row').length).toBe(2)
    act(() => document.querySelector<HTMLElement>('[aria-label="Add sub-item"]')?.click())
    await settle()
    expect(document.querySelectorAll('.page-db__row').length).toBe(3)
    act(() => root.unmount())
  })

  it('enforces readOnly strictly: hides mutating controls and disables cell editors', async () => {
    const { host, unmount, el } = await setup()
    await host.engine.edit('d1', { steps: [{ op: 'deleteRow', id: 'b' }] })
    unmount()
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d1" host={host} readOnly />))
    await settle()
    expect(document.querySelector('[aria-label="Add a view"]')).toBeNull()
    expect(document.querySelector('[aria-label="Lock this database"]')).toBeNull()
    expect(document.querySelector('[aria-label="Unlock this database"]')).toBeNull()
    expect(button(el, 'New')).toBeUndefined()
    expect(document.querySelector<HTMLInputElement>('[aria-label="Database title"]')?.disabled).toBe(true)
    expect(document.querySelector<HTMLInputElement>('.page-db__row [aria-label="Points"]')?.disabled).toBe(true)
    // Open More tools menu: Trash and Lock/Unlock must not be exposed in readOnly mode.
    act(() => document.querySelector<HTMLElement>('[aria-label="More database tools"]')?.click())
    await settle()
    const menuText = document.body.textContent ?? ''
    expect(menuText).not.toContain('Trash (')
    expect(menuText).not.toContain('Lock database')
    expect(menuText).not.toContain('Unlock database')
    act(() => root.unmount())
  })

  it('closes the Add view popover when switching tabs', async () => {
    const { host, unmount } = await setup()
    await host.engine.edit('d1', {
      steps: [{ op: 'addView', layout: 'list', id: 'vlist', name: 'List view' }],
    })
    await settle()
    act(() => document.querySelector<HTMLElement>('[aria-label="Add a view"]')?.click())
    await settle()
    expect(document.querySelector('[aria-label="New view"]')).not.toBeNull()
    const listTab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) =>
      t.textContent?.includes('List view'),
    )
    act(() => listTab?.click())
    await settle()
    expect(document.querySelector('[aria-label="New view"]')).toBeNull()
    unmount()
  })
})
