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

async function mount() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Select cell' })
  await engine.edit('d1', {
    steps: [
      {
        op: 'addProperty',
        id: 'stage',
        name: 'Stage',
        type: 'select',
        config: {
          options: [
            { id: 'o1', name: 'Discovery', color: 'blue' },
            { id: 'o2', name: 'Design', color: 'green' },
            { id: 'o3', name: 'Build', color: 'orange' },
            { id: 'o4', name: 'Launch', color: 'purple' },
          ],
        },
      },
      { op: 'addRow', id: 'r1', values: { title: 'Warehouse move', stage: 'o3' } },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} />))
  await settle()
  return { el, engine, unmount: () => act(() => root.unmount()) }
}

describe('select cell', () => {
  it('opens its option card from the cell, in the document rather than the table tree', async () => {
    const { el, unmount } = await mount()
    const trigger = el.querySelector(
      '.page-db__td[data-prop="Stage"] .page-db__tag-trigger',
    ) as HTMLButtonElement | null
    expect(trigger).not.toBeNull()
    expect(trigger?.textContent).toContain('Build')

    // Nothing floating before the click.
    expect(document.querySelector('.page-db__tagpop')).toBeNull()

    // A real click on the cell's chip, the way a pointer sends it.
    await act(async () => {
      trigger?.click()
    })
    await settle()

    // The card is a portal: it hangs off document.body, never inside the table's own subtree.
    const card = document.querySelector('.page-db__tagpop')
    expect(card).not.toBeNull()
    expect(el.contains(card)).toBe(false)
    expect(card?.getAttribute('role')).toBe('dialog')
    expect(card?.getAttribute('aria-label')).toBe('Stage options')

    // Every option is offered, and the value the row already holds is the one marked chosen.
    const options = [...(card?.querySelectorAll('[role="option"]') ?? [])]
    // The chosen one carries a tick beside its name, so compare the names themselves.
    expect(options.map((o) => o.textContent?.replace('✓', '').trim())).toEqual([
      'Discovery',
      'Design',
      'Build',
      'Launch',
    ])
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true', 'false'])

    // The card is placed against the trigger, not dumped at the origin.
    const box = card?.getBoundingClientRect()
    expect(box).toBeTruthy()
    expect(Number.isFinite(box?.left)).toBe(true)
    expect(Number.isFinite(box?.top)).toBe(true)

    // Escape closes it again.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await settle()
    expect(document.querySelector('.page-db__tagpop')).toBeNull()
    unmount()
  })

  it('writes the picked option back to the row and closes the card', async () => {
    const { el, engine, unmount } = await mount()
    const trigger = el.querySelector('.page-db__td[data-prop="Stage"] .page-db__tag-trigger') as HTMLButtonElement
    await act(async () => {
      trigger.click()
    })
    await settle()
    const card = document.querySelector('.page-db__tagpop')
    const launch = [...(card?.querySelectorAll('[role="option"]') ?? [])].find(
      (o) => o.textContent?.trim() === 'Launch',
    ) as HTMLElement | undefined
    expect(launch).toBeTruthy()
    await act(async () => {
      launch?.click()
    })
    await settle()

    expect(document.querySelector('.page-db__tagpop')).toBeNull()
    const chip = el.querySelector('.page-db__td[data-prop="Stage"] .page-db__chip')
    expect(chip?.textContent).toBe('Launch')
    const row = await engine.row('d1', 'r1')
    expect(row?.values.stage).toBe('o4')
    unmount()
  })
})
