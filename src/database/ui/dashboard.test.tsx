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

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 40)))

async function setup() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  const host: DatabaseHost = { store, engine }
  await engine.createDatabase({ id: 'd1', title: 'One' })
  await engine.createDatabase({ id: 'd2', title: 'Two' })
  await engine.edit('d1', { steps: [{ op: 'addRow', id: 'a', values: { title: 'Alpha' } }] })
  await engine.edit('d2', { steps: [{ op: 'addRow', id: 'b', values: { title: 'Beta' } }] })
  await engine.edit('d1', {
    steps: [
      { op: 'addView', layout: 'dashboard', id: 'vdash' },
      {
        op: 'updateView',
        id: 'vdash',
        changes: {
          options: {
            widgets: [
              { id: 'w1', databaseId: 'd1', height: 'short' },
              { id: 'w2', databaseId: 'd2' },
            ],
          },
        },
      },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={host} initialViewId="vdash" />))
  await settle()
  return { el, host, engine, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('DashboardView', () => {
  it('shows widgets from two databases and updates when a row changes', async () => {
    const { el, engine, unmount } = await setup()
    await settle()
    const widgets = document.querySelectorAll('.page-db__dash-widget')
    expect(widgets.length).toBe(2)
    const values = () => [...document.querySelectorAll<HTMLInputElement>('.page-db__dash-grid input')].map((i) => i.value)
    expect(values()).toContain('Alpha')
    expect(values()).toContain('Beta')
    await act(async () => {
      await engine.edit('d2', { steps: [{ op: 'addRow', id: 'c', values: { title: 'Gamma' } }] })
    })
    await settle()
    expect(values()).toContain('Gamma')
    unmount()
  })

  it('adds, resizes and removes widgets in edit mode', async () => {
    const { el, host, unmount } = await setup()
    await settle()
    act(() => {
      ;[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Edit dashboard')?.click()
    })
    await settle()
    const height = document.querySelector<HTMLElement>('button[aria-label="Widget height for d2"]')
    expect(height).not.toBeNull()
    if (height) {
      act(() => height.click())
      await settle()
      const option = document.body.querySelector<HTMLElement>('[role="option"][data-value="tall"]')
      expect(option).not.toBeNull()
      act(() => option?.click())
      await settle()
    }
    act(() => document.querySelector<HTMLElement>('[aria-label="Remove widget for d1"]')?.click())
    await settle()
    const db = await host.store.getDatabase('d1')
    const dash = db?.schema.views.find((v) => v.layout === 'dashboard')
    const widgets = dash?.options['widgets'] as { databaseId: string; height?: string }[]
    expect(widgets.map((w) => w.databaseId)).toEqual(['d2'])
    expect(widgets[0]?.height).toBe('tall')
    expect(document.querySelectorAll('.page-db__dash-widget').length).toBe(1)
    unmount()
  })
})
