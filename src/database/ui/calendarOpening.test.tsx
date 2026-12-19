// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))
const calLabel = (el: HTMLElement) => el.querySelector('.page-db__cal-label')?.textContent ?? ''
const calItems = (el: HTMLElement) => el.querySelectorAll('.page-db__cal-item').length

beforeEach(() => {
  // Only the clock is faked, so React's scheduling and the settle delay stay real.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-16T09:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

async function mount() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'due', name: 'Target', type: 'date' },
      { op: 'addView', id: 'v_cal', layout: 'calendar', name: 'Calendar' },
      { op: 'updateView', id: 'v_cal', changes: { options: { dateProperty: 'due' } } },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} initialViewId="v_cal" />))
  await settle()
  return { el, engine, unmount: () => act(() => root.unmount()) }
}

const addDatedRow = (engine: ReturnType<typeof createDatabaseEngine>, id: string, due: string) =>
  act(async () => {
    await engine.edit('d1', {
      steps: [{ op: 'addRow', id, values: { title: `Row ${id}`, due: { start: due } } }],
    })
  })

describe('calendar opening month', () => {
  it('moves to the first month with data when the rows arrive after the view mounts', async () => {
    const { el, engine, unmount } = await mount()
    expect(calLabel(el)).toBe('December 2026')
    await addDatedRow(engine, 'a', '2027-02-10')
    await settle()
    expect(calLabel(el)).toBe('February 2027')
    expect(calItems(el)).toBe(1)
    unmount()
  })

  it('stays on the month the reader navigated to when more rows arrive', async () => {
    const { el, engine, unmount } = await mount()
    await addDatedRow(engine, 'a', '2027-02-10')
    await settle()
    const next = el.querySelector<HTMLElement>('[aria-label="Next"]')
    act(() => next?.click())
    await settle()
    expect(calLabel(el)).toBe('March 2027')
    await addDatedRow(engine, 'b', '2027-04-02')
    await settle()
    expect(calLabel(el)).toBe('March 2027')
    unmount()
  })

  it('Today returns to the month that holds today', async () => {
    const { el, engine, unmount } = await mount()
    await addDatedRow(engine, 'a', '2027-02-10')
    await settle()
    const prev = el.querySelector<HTMLElement>('[aria-label="Previous"]')
    act(() => prev?.click())
    await settle()
    act(() => prev?.click())
    await settle()
    expect(calLabel(el)).toBe('December 2026')
    const today = [...el.querySelectorAll<HTMLElement>('.page-db__cal-head button')].find(
      (b) => b.textContent.trim() === 'Today',
    )
    act(() => today?.click())
    await settle()
    expect(calLabel(el)).toBe('December 2026')
    act(() => el.querySelector<HTMLElement>('[aria-label="Next"]')?.click())
    await settle()
    act(() =>
      [...el.querySelectorAll<HTMLElement>('.page-db__cal-head button')]
        .find((b) => b.textContent.trim() === 'Today')
        ?.click(),
    )
    await settle()
    expect(calLabel(el)).toBe('December 2026')
    unmount()
  })
})
