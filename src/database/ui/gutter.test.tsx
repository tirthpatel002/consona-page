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

async function mount(sortBy?: string) {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  await engine.edit('d1', {
    steps: [
      { op: 'addRow', id: 'r1', values: { title: 'Billing migration' } },
      { op: 'addRow', id: 'r2', values: { title: 'Warehouse cost review' } },
    ],
  })
  if (sortBy) {
    const view = (await engine.schema('d1')).schema.views[0]?.id ?? ''
    await engine.edit('d1', {
      steps: [{ op: 'updateView', id: view, changes: { sorts: [{ property: sortBy, direction: 'asc' }] } }],
    })
  }
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} />))
  await settle()
  return { el, unmount: () => act(() => root.unmount()) }
}

const rowBoxes = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLInputElement>('.page-db__row .page-db__gutter input[type="checkbox"]')]

describe('the table gutter', () => {
  it('offers every row a selection box and a drag handle', async () => {
    const { el, unmount } = await mount()
    expect(rowBoxes(el).length).toBe(2)
    const grips = [...el.querySelectorAll<HTMLButtonElement>('.page-db__row .page-db__grip')]
    expect(grips.length).toBe(2)
    expect(grips[0]?.disabled).toBe(false)
    expect(grips[0]?.getAttribute('draggable')).toBe('true')
    unmount()
  })

  it('keeps the handle on a sorted view and says why it will not move', async () => {
    const { el, unmount } = await mount('title')
    const grip = el.querySelector<HTMLButtonElement>('.page-db__row .page-db__grip')
    expect(grip).not.toBeNull()
    expect(grip?.disabled).toBe(true)
    expect(grip?.getAttribute('title') ?? '').toContain('Sorted by')
    unmount()
  })

  it('selects every row from the header, and clears them again', async () => {
    const { el, unmount } = await mount()
    const all = el.querySelector<HTMLInputElement>('.page-db__select-all')
    expect(all).not.toBeNull()
    act(() => all?.click())
    await settle()
    expect(rowBoxes(el).every((b) => b.checked)).toBe(true)
    const head = el.querySelector<HTMLInputElement>('.page-db__select-all')
    expect(head?.checked).toBe(true)
    act(() => head?.click())
    await settle()
    expect(rowBoxes(el).some((b) => b.checked)).toBe(false)
    unmount()
  })

  it('shows the header box as partly chosen when one row is picked', async () => {
    const { el, unmount } = await mount()
    act(() => rowBoxes(el)[0]?.click())
    await settle()
    const head = el.querySelector<HTMLInputElement>('.page-db__select-all')
    expect(head?.checked).toBe(false)
    expect(head?.indeterminate).toBe(true)
    unmount()
  })
})
