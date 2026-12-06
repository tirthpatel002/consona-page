// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { VIEW_LAYOUTS } from '../types'
import { DatabaseView } from './DatabaseView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
afterEach(() => {
  document.body.innerHTML = ''
})

const nameOf = (node: Element): string => {
  const labelled = node.getAttribute('aria-label') ?? ''
  if (labelled.trim()) return labelled
  const by = node.getAttribute('aria-labelledby')
  if (by && document.getElementById(by)?.textContent.trim()) return 'labelled'
  if (node.id && document.querySelector(`label[for="${node.id}"]`)) return 'labelled'
  if (node.closest('label')?.textContent.trim()) return 'labelled'
  if ('placeholder' in node && (node as HTMLInputElement).placeholder) return 'placeholder'
  if (node.getAttribute('title')) return 'title'
  return node.textContent.trim()
}

describe('keyboard and accessible names on every layout', () => {
  for (const layout of VIEW_LAYOUTS) {
    it(`${layout}: controls are named and not removed from the tab order`, async () => {
      const store = createMemoryDatabaseStore()
      const engine = createDatabaseEngine({ store })
      await engine.createDatabase({ id: 'd', title: 'Tasks' })
      await engine.edit('d', {
        steps: [
          { op: 'addProperty', id: 'pts', name: 'Points', type: 'number' },
          { op: 'addProperty', id: 'when', name: 'When', type: 'date' },
          { op: 'addRow', id: 'a', values: { title: 'Alpha', pts: 3, when: '2026-12-01' } },
          { op: 'addRow', id: 'b', values: { title: 'Beta', pts: 9 } },
        ],
      })
      const added = await engine.edit('d', { steps: [{ op: 'addView', layout, id: 'v', name: layout }] })
      expect(added.ok).toBe(true)
      const el = document.createElement('div')
      document.body.appendChild(el)
      const root = createRoot(el)
      act(() => root.render(<DatabaseView databaseId="d" host={{ store, engine }} initialViewId="v" />))
      await act(() => new Promise<void>((r) => setTimeout(r, 60)))
      expect(el.querySelector('.page-db')?.getAttribute('data-layout')).toBe(layout)
      const controls = [...el.querySelectorAll('button, input, select, textarea, [role="button"], [role="tab"]')]
      expect(controls.length).toBeGreaterThan(0)
      const unnamed = controls.filter((c) => !nameOf(c)).map((c) => c.outerHTML.slice(0, 120))
      expect(unnamed).toEqual([])
      const trapped = controls.filter(
        (c) => c.getAttribute('tabindex') !== null && Number(c.getAttribute('tabindex')) > 0,
      )
      expect(trapped).toEqual([])
      act(() => root.unmount())
    })
  }
})
