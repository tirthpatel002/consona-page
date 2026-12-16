// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 80)))

afterEach(() => {
  document.body.innerHTML = ''
})

/** The header properties in order, and the property behind each cell in the same row. */
function pairUp(el: HTMLElement) {
  const heads = [...el.querySelectorAll('.page-db__th')].map((th) => th.getAttribute('data-prop'))
  const row = el.querySelector('.page-db__row')
  const cells = [...(row?.querySelectorAll('.page-db__td') ?? [])].map((td) => td.getAttribute('data-prop'))
  return { heads, cells }
}

async function mount() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Mixed' })
  await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'notes', name: 'Notes', type: 'text', config: {} },
      { op: 'addProperty', id: 'pick', name: 'Pick', type: 'select', config: { options: [] } },
      { op: 'addProperty', id: 'done', name: 'Done', type: 'checkbox', config: {} },
      { op: 'addProperty', id: 'docs', name: 'Documents', type: 'files', config: {} },
      { op: 'addRow', id: 'r1', values: { title: 'Row one' } },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} />))
  await settle()
  return { el, engine, unmount: () => act(() => root.unmount()) }
}

describe('column alignment', () => {
  it('puts every header over its own cells in a table that mixes text, select, checkbox and files', async () => {
    const { el, unmount } = await mount()
    const { heads, cells } = pairUp(el)
    expect(heads).toEqual(['Name', 'Notes', 'Pick', 'Done', 'Documents'])
    expect(cells).toEqual(heads)
    unmount()
  })

  it('keeps them paired when a files column is added to the table', async () => {
    const { el, engine, unmount } = await mount()
    await act(async () => {
      await engine.edit('d1', {
        steps: [{ op: 'addProperty', id: 'extra', name: 'Sign-off', type: 'files', config: {} }],
      })
    })
    await settle()
    const { heads, cells } = pairUp(el)
    expect(heads).toEqual(['Name', 'Notes', 'Pick', 'Done', 'Documents', 'Sign-off'])
    expect(cells).toEqual(heads)
    unmount()
  })
})
