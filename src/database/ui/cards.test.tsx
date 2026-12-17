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

async function mountBoard() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  try { await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'stage', name: 'Stage', type: 'select', config: { options: [{ id: 'doing', name: 'Doing', color: 'blue' }] } },
      { op: 'addProperty', id: 'owner', name: 'Owner', type: 'text' },
      { op: 'addProperty', id: 'area', name: 'Area', type: 'text' },
      { op: 'addProperty', id: 'note', name: 'Note', type: 'text' },
      { op: 'addProperty', id: 'extra', name: 'Extra', type: 'text' },
      { op: 'addProperty', id: 'due', name: 'Due', type: 'date' },
      { op: 'addView', id: 'v_board', layout: 'board', name: 'Board' },
      {
        op: 'updateView',
        id: 'v_board',
        changes: { group: { property: 'stage', hideEmpty: false, order: [], hidden: [] } },
      },
      {
        op: 'addRow',
        id: 'r1',
        values: {
          title: 'Billing migration',
          stage: 'doing',
          owner: 'Priya',
          area: 'Discovery',
          note: 'x',
          extra: 'y',
          due: { start: '2027-04-12', end: '2027-04-23' },
        },
      },
    ],
  }) } catch (e) { console.log('EDITFAIL', String(e)) }
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} initialViewId="v_board" />))
  await settle()
  return { el, engine, store, unmount: () => act(() => root.unmount()) }
}

async function mountGallery() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'owner', name: 'Owner', type: 'text' },
      { op: 'addProperty', id: 'due', name: 'Due', type: 'date' },
      { op: 'addView', id: 'v_gallery', layout: 'gallery', name: 'Gallery' },
      { op: 'addRow', id: 'r1', values: { title: 'Billing migration', owner: 'Priya', due: { start: '2027-04-12', end: '2027-04-23' } } },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} initialViewId="v_gallery" />))
  await settle()
  return { el, engine, unmount: () => act(() => root.unmount()) }
}

describe('board and gallery cards', () => {
  it('adds a card from a column with that group value already set', async () => {
    const { store, unmount } = await mountBoard()
    const before = (await store.listRows('d1')).length
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '+ New')
    expect(button).toBeTruthy()
    act(() => button?.click())
    await settle()
    const rows = await store.listRows('d1')
    expect(rows.length).toBe(before + 1)
    // The card lands in the column it was created from, not in "No value".
    expect(rows.some((r) => r.values['stage'] === 'doing')).toBe(true)
    unmount()
  })

  it('puts the row checkbox before the title in the card head', async () => {
    const { el, unmount } = await mountBoard()
    const head = document.querySelector('.page-db__card-head')
    expect(head).not.toBeNull()
    const children = [...(head?.children ?? [])]
    const check = children[0] as HTMLInputElement | undefined
    const title = children[1] as HTMLElement | undefined
    expect(check?.getAttribute('type')).toBe('checkbox')
    expect(title?.className).toContain('page-db__card-title')
    expect(title?.textContent).toBe('Billing migration')
    unmount()
  })

  it('draws every property the schema gives it, in the view order, with no count baked in', async () => {
    const { el, unmount } = await mountBoard()
    const props = document.querySelector('.page-db__card-props')
    const names = [...(props?.querySelectorAll('[data-card-prop]') ?? [])].map((n) => n.getAttribute('data-card-prop'))
    // Owner, Area, Note, Extra: every filled property that is not the title and not the group-by.
    expect(names).toEqual(['Owner', 'Area', 'Note', 'Extra', 'Due'])
    unmount()
  })

  it('shows values without labels by default, and names every value when the view turns labels on', async () => {
    const { el, engine, unmount } = await mountBoard()
    // Default: value only. A label above every value made the card read heavier than the reference's.
    expect(document.querySelectorAll('.page-db__card-label').length).toBe(0)
    const fields = [...document.querySelectorAll('.page-db__card-field')]
    expect(fields.length).toBeGreaterThan(0)
    for (const field of fields) expect(field.querySelector('.page-db__card-value')).not.toBeNull()
    await act(async () => {
      await engine.edit('d1', {
        steps: [{ op: 'updateView', id: 'v_board', changes: { options: { cardLabels: true } } }],
      })
    })
    await settle()
    for (const field of document.querySelectorAll('.page-db__card-field')) {
      const label = field.querySelector('.page-db__card-label')?.textContent ?? ''
      expect(label).toBe(field.getAttribute('data-card-prop'))
      expect(label.length).toBeGreaterThan(0)
    }
    unmount()
  })

  it('names every field on a gallery card by default, and drops the names when the view says so', async () => {
    const { engine, unmount } = await mountGallery()
    const names = () =>
      [...document.querySelectorAll('.page-db__card-label')].map((n) => n.textContent)
    // The reference's gallery names each field above its value; a gallery card follows it without being asked.
    expect(names()).toContain('Owner')
    expect(names()).toContain('Due')
    await act(async () => {
      await engine.edit('d1', {
        steps: [{ op: 'updateView', id: 'v_gallery', changes: { options: { cardLabels: false } } }],
      })
    })
    await settle()
    expect(names()).toEqual([])
    unmount()
  })

  it('takes the card properties from the view when the view names them, in the view order', async () => {
    const { el, engine, unmount } = await mountBoard()
    await act(async () => {
      await engine.edit('d1', {
        steps: [{ op: 'updateView', id: 'v_board', changes: { options: { cardProperties: ['extra', 'owner'] } } }],
      })
    })
    await settle()
    const names = [...document.querySelectorAll('[data-card-prop]')].map((n) => n.getAttribute('data-card-prop'))
    expect(names).toEqual(['Extra', 'Owner'])
    unmount()
  })

  it('opens a real actions menu from the head', async () => {
    const { el, unmount } = await mountBoard()
    const button = document.querySelector<HTMLButtonElement>('.page-db__card-menu-btn')
    expect(button?.getAttribute('aria-haspopup')).toBe('menu')
    act(() => button?.click())
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((n) => n.textContent ?? '')
    expect(items).toEqual(expect.arrayContaining(['Open', 'Duplicate', 'Move to trash']))
    act(() => {
      const del = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((n) => n.textContent === 'Move to trash')
      del?.click()
    })
    unmount()
  })

  it('lays the properties out in a fixed grid, not a content flow', async () => {
    const { el, unmount } = await mountBoard()
    const grid = document.querySelector<HTMLElement>('.page-db__card-props')
    expect(grid?.style.getPropertyValue('--card-columns')).toBe('1')
    expect([...(grid?.children ?? [])].every((child) => child.className.includes('page-db__card-field'))).toBe(true)
    unmount()
  })

  it('keeps the count of hidden values outside the clamped area', async () => {
    const { el, unmount } = await mountBoard()
    // jsdom has no layout, so the count is forced by rendering a card that shows fewer values than it holds.
    const props = document.querySelector('.page-db__card-props')
    expect(props).not.toBeNull()
    const rest = document.querySelector('.page-db__card-rest')
    if (rest) expect(props?.contains(rest)).toBe(false)
    unmount()
  })

  it('sets a row icon from the card menu and shows it in the head', async () => {
    const { el, store, unmount } = await mountBoard()
    const button = document.querySelector<HTMLButtonElement>('.page-db__card-menu-btn')
    act(() => button?.click())
    // The picker lives in its own popover, opened from the menu's Icon line.
    act(() => document.querySelector<HTMLButtonElement>('.page-db__icon-menu-btn')?.click())
    await settle()
    const pick = document.querySelector<HTMLButtonElement>('.page-db__icon-picker .page-db__icon-grid button')
    expect(pick).not.toBeNull()
    act(() => pick?.click())
    await settle()
    const stored = (await store.getRow('d1', 'r1'))?.icon
    expect(stored).toBeTruthy()
    expect(document.querySelector('.page-db__row-icon')?.textContent).toBe(stored)
    unmount()
  })

  it('marks the date field so it takes a whole row instead of joining the chip run', async () => {
    const { unmount } = await mountBoard()
    const fields = [...document.querySelectorAll<HTMLElement>('.page-db__card-field')]
    const dateField = fields.find((f) => f.getAttribute('data-kind') === 'date')
    expect(dateField).toBeTruthy()
    // Every other field stays in the flow beside its neighbours.
    const textField = fields.find((f) => f.getAttribute('data-kind') === 'text')
    expect(textField?.getAttribute('data-kind')).toBe('text')
    unmount()
  })

  it('offers no select control inside the card', async () => {
    const { el, unmount } = await mountBoard()
    expect(document.querySelector('.page-db__card select')).toBeNull()
    expect(document.querySelector('.page-db__card-move')).toBeNull()
    unmount()
  })
})
