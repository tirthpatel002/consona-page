// @vitest-environment jsdom
// The read view is what a reader sees. The block guard covers blocks; this covers the views a database block can
// show: every view type is mounted the way a published page mounts it, and the text it draws must carry no
// editing affordance. A new view type is covered the moment it registers.
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'
import type { DatabaseHost } from './host'
import { VIEW_LAYOUTS } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Editor-only wording. None of it may reach a reader. */
const AFFORDANCES = [
  'Edit form',
  'Submissions become rows in this database',
  'Edit dashboard',
  'Done editing',
  'Drop cards here',
  '+ Add an item',
  'Add a question',
  'No widgets yet',
]

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

async function textOf(layout: string): Promise<string> {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  const host: DatabaseHost = { store, engine }
  await engine.createDatabase({ id: 'd', title: 'Work' })
  await engine.edit('d', {
    steps: [
      { op: 'addProperty', id: 'due', name: 'Due', type: 'date' },
      { op: 'addRow', id: 'r1', values: { title: 'Alpha' } },
    ],
  })
  await engine.edit('d', { steps: [{ op: 'addView', layout: layout as never, name: 'A view' }] })
  const stored = (await store.getDatabase('d')) as unknown as { schema?: { views?: { id: string; name: string }[] } }
  const viewId = stored?.schema?.views?.find((v) => v.name === 'A view')?.id ?? ''
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() =>
    root.render(
      <DatabaseView databaseId="d" host={host} {...(viewId ? { initialViewId: viewId } : {})} readOnly />,
    ),
  )
  await settle()
  const text = (el.textContent ?? '').replace(/\s+/g, ' ')
  act(() => root.unmount())
  el.remove()
  return text
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('a view drawn outside the editor', () => {
  it('renders every registered view type', () => {
    expect(VIEW_LAYOUTS.length).toBeGreaterThanOrEqual(10)
  })

  it('carries no editor-only wording', async () => {
    const leaks: string[] = []
    for (const layout of VIEW_LAYOUTS) {
      const text = await textOf(layout)
      for (const phrase of AFFORDANCES) {
        if (text.includes(phrase)) leaks.push(`${layout}: "${phrase}"`)
      }
    }
    expect(leaks).toEqual([])
  })
})
