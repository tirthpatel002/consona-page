// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => {
  document.body.innerHTML = ''
})

describe('10k row table', () => {
  it('mounts a small window of rows and stays inside a time budget', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'big', title: 'Big' })
    const steps = Array.from({ length: 10_000 }, (_, i) => ({
      op: 'addRow' as const,
      id: `r${String(i)}`,
      values: { title: `Row ${String(i)}` },
    }))
    for (let i = 0; i < steps.length; i += 1000) {
      await engine.edit('big', { steps: steps.slice(i, i + 1000) })
    }
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    const t0 = performance.now()
    act(() => root.render(<DatabaseView databaseId="big" host={{ store, engine }} />))
    for (let i = 0; i < 100 && el.querySelectorAll('.page-db__row').length === 0; i++) {
      await act(() => new Promise<void>((r) => setTimeout(r, 50)))
    }
    const elapsed = performance.now() - t0
    const mounted = el.querySelectorAll('.page-db__row').length
    expect(mounted).toBeGreaterThan(0)
    expect(mounted).toBeLessThan(120)
    expect(el.querySelector('.page-db__count')?.textContent).toBe('10000 rows')
    expect(el.querySelector('[data-spacer="after"]')).not.toBeNull()
    expect(elapsed).toBeLessThan(5000)
    act(() => root.unmount())
  }, 60_000)
})
