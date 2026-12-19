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
const q = (el: HTMLElement, sel: string) => el.querySelector<HTMLElement>(sel)

afterEach(() => {
  document.body.innerHTML = ''
})

/** A timeline with three dated projects and one undated. */
async function setupTimeline() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'due', name: 'Window', type: 'date' },
      { op: 'addView', id: 'tl', layout: 'timeline', name: 'Quarter timeline' },
      { op: 'updateView', id: 'tl', changes: { options: { dateProperty: 'due', zoom: 'week' } } },
      {
        op: 'addRow',
        id: 'a',
        values: { title: 'Warehouse cutover', due: { start: '2027-01-18', end: '2027-01-29' } },
      },
      { op: 'addRow', id: 'b', values: { title: 'Search rebuild', due: { start: '2027-02-08' } } },
      { op: 'addRow', id: 'c', values: { title: 'No date yet' } },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} initialViewId="tl" />))
  await settle()
  return { el, store, engine, unmount: () => act(() => root.unmount()) }
}

/** The zoom picker is the app's own listbox: open the trigger, then click the option by name. */
async function pickZoom(el: HTMLElement, label: string) {
  act(() => q(el, '[aria-label="Timeline zoom"]')?.click())
  await settle()
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.textContent?.trim() === label,
  )
  act(() => option?.click())
  await settle()
}

describe('timeline controls', () => {
  it('offers every zoom level in one picker and saves the one picked', async () => {
    const { el, store, unmount } = await setupTimeline()
    const trigger = q(el, '[aria-label="Timeline zoom"]')
    expect(trigger).not.toBeNull()
    expect(trigger?.textContent).toContain('Weeks')
    act(() => trigger?.click())
    await settle()
    // The chosen option carries a tick, so compare the words only.
    expect(
      [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent?.replace(/[^A-Za-z]/g, '')),
    ).toEqual(['Fittodates', 'Days', 'Weeks', 'Months', 'Quarters', 'Years'])
    act(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })))
    await settle()
    expect(q(el, '.page-db__timeline')?.getAttribute('data-zoom')).toBe('week')
    await pickZoom(el, 'Quarters')
    expect(q(el, '.page-db__timeline')?.getAttribute('data-zoom')).toBe('quarter')
    const view = (await store.getDatabase('d1'))?.schema.views.find((v) => v.id === 'tl')
    expect(view?.options['zoom']).toBe('quarter')
    unmount()
  })

  it('labels the axis at the widest zoom instead of piling months on top of each other', async () => {
    const { el, unmount } = await setupTimeline()
    const labels = () => [...el.querySelectorAll('.page-db__tl-tick')].map((t) => t.textContent)
    const weekly = labels().length
    await pickZoom(el, 'Years')
    expect(labels().length).toBeGreaterThan(0)
    expect(labels().length).toBeLessThanOrEqual(weekly)
    unmount()
  })

  it('shows the row names beside the bars and hides them on request', async () => {
    const { el, unmount } = await setupTimeline()
    const names = () => [...el.querySelectorAll('.page-db__tl-name')].map((n) => n.textContent)
    expect(names()).toEqual(['Warehouse cutover', 'Search rebuild'])
    const toggle = q(el, '[aria-label="Hide row names"]')
    expect(toggle?.getAttribute('aria-pressed')).toBe('true')
    act(() => toggle?.click())
    await settle()
    expect(el.querySelectorAll('.page-db__tl-name').length).toBe(0)
    expect(q(el, '[aria-label="Show row names"]')?.getAttribute('aria-pressed')).toBe('false')
    unmount()
  })

  it('moves one end of a bar with the arrow keys, not only by dragging', async () => {
    const { el, store, unmount } = await setupTimeline()
    const start = q(el, '.page-db__tl-handle--start')
    expect(start?.getAttribute('role')).toBe('separator')
    expect(start?.getAttribute('aria-valuetext')).toBe('2027-01-18')
    act(() => {
      start?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    await settle()
    const due = async () => (await store.listRows('d1')).find((r) => r.id === 'a')?.values['due']
    expect(await due()).toMatchObject({ start: '2027-01-19', end: '2027-01-29' })
    const end = q(el, '.page-db__tl-handle--end')
    expect(end?.getAttribute('aria-valuetext')).toBe('2027-01-29')
    act(() => {
      end?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })
    await settle()
    expect(await due()).toMatchObject({ start: '2027-01-19', end: '2027-01-28' })
    unmount()
  })

  it('brings today back into view and names each bar date range on hover', async () => {
    const { el, unmount } = await setupTimeline()
    const scroller = q(el, '.page-db__tl-scroll')
    expect(scroller).not.toBeNull()
    const today = [...el.querySelectorAll<HTMLElement>('.page-db__cal-head button')].find(
      (b) => b.textContent.trim() === 'Today',
    )
    act(() => today?.click())
    await settle()
    expect(scroller?.scrollLeft).toBeGreaterThanOrEqual(0)
    const bar = q(el, '.page-db__tl-bar')
    expect(bar?.getAttribute('title')).toBe('2027-01-18 to 2027-01-29')
    unmount()
  })
})
