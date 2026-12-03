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

async function setup(locked = false) {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  const host: DatabaseHost = { store, engine }
  await engine.createDatabase({ id: 'd1', title: 'Tasks' })
  await engine.createDatabase({ id: 'd2', title: 'Log' })
  await engine.edit('d2', { steps: [{ op: 'addProperty', id: 'pts', name: 'Points', type: 'number' }] })
  await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'pts', name: 'Points', type: 'number' },
      {
        op: 'addProperty',
        id: 'act',
        name: 'Log it',
        type: 'button',
        config: {
          label: 'Log this task',
          action: [
            {
              do: 'addRowTo',
              database: 'd2',
              values: { title: '{{title}} logged', pts: '{{Points}}' },
            },
          ],
        },
      },
      { op: 'addRow', id: 'a', values: { title: 'Alpha', pts: 3 } },
      { op: 'addRow', id: 'b', values: { title: 'Beta', pts: 9 } },
    ],
  })
  if (locked) await engine.edit('d1', { steps: [{ op: 'lock', locked: true }] })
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

describe('Button property', () => {
  it('clicking the cell button creates a row in the other database with variables filled in', async () => {
    const { el, host, unmount } = await setup()
    const cellButton = [...el.querySelectorAll<HTMLButtonElement>('.page-db__btn-cell')].find(
      (b) => b.textContent.trim() === 'Log this task',
    )
    expect(cellButton).toBeTruthy()
    await act(async () => cellButton?.click())
    await settle()
    const logRows = await host.store.listRows('d2')
    expect(logRows.length).toBe(1)
    expect(logRows[0].values.title).toBe('Alpha logged')
    expect(logRows[0].values.pts).toBe(3)
    unmount()
  })

  it('is disabled when the database is locked', async () => {
    const { el, host, unmount } = await setup(true)
    const cellButton = el.querySelector<HTMLButtonElement>('.page-db__btn-cell')
    expect(cellButton?.disabled).toBe(true)
    await act(async () => cellButton?.click())
    await settle()
    expect((await host.store.listRows('d2')).length).toBe(0)
    unmount()
  })
})
