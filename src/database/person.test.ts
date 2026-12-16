import { describe, expect, it } from 'vitest'
import { createDatabaseEngine, type DatabaseStep } from './engine'
import { createMemoryDatabaseStore } from './memoryStore'
import { LOCAL_AUTHOR } from './types'

const NOW = Date.parse('2026-12-04T12:00:00Z')

const setup = async () => {
  const store = createMemoryDatabaseStore()
  let t = NOW
  const engine = createDatabaseEngine({ store, now: () => t++ })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  const steps: DatabaseStep[] = [
    {
      op: 'addProperty',
      id: 'people',
      name: 'People',
      type: 'person',
      config: {
        people: [
          { id: 'p-ivy', name: 'Ivy Chen' },
          { id: 'p-dev', name: 'Dev Shah' },
        ],
      },
    },
    { op: 'addProperty', id: 'made', name: 'Created by', type: 'created_by' },
    { op: 'addProperty', id: 'touched', name: 'Last edited by', type: 'last_edited_by' },
  ]
  const added = await engine.edit('d1', { steps })
  expect(added.ok).toBe(true)
  return { engine }
}

describe('people properties', () => {
  it('keeps a person as an id and a name, and shows the names', async () => {
    const { engine } = await setup()
    await engine.edit('d1', { steps: [{ op: 'addRow', id: 'r1', values: { title: 'Launch' } }] })
    const set = await engine.edit('d1', {
      steps: [{ op: 'updateRow', id: 'r1', values: { people: [{ id: 'p-ivy', name: 'Ivy Chen' }] } }],
    })
    expect(set.ok).toBe(true)
    const row = await engine.row('d1', 'r1')
    expect(row?.values.people).toEqual([{ id: 'p-ivy', name: 'Ivy Chen' }])
  })

  it('refuses a person the property does not list, so a stray name cannot appear', async () => {
    const { engine } = await setup()
    await engine.edit('d1', { steps: [{ op: 'addRow', id: 'r1', values: { title: 'Launch' } }] })
    const bad = await engine.edit('d1', {
      steps: [{ op: 'updateRow', id: 'r1', values: { people: [{ id: 'p-nobody', name: 'Nobody' }] } }],
    })
    expect(bad.ok).toBe(false)
  })

  it('fills created by and last edited by with the local author and refuses a typed value', async () => {
    const { engine } = await setup()
    await engine.edit('d1', { steps: [{ op: 'addRow', id: 'r1', values: { title: 'Launch' } }] })
    // The read model is what a person sees in the table: the author columns are already names.
    const read = await engine.query('d1')
    const values = read.rows[0]?.values
    expect(values?.['Created by']).toBe(LOCAL_AUTHOR)
    expect(values?.['Last edited by']).toBe(LOCAL_AUTHOR)
    const typed = await engine.edit('d1', {
      steps: [{ op: 'updateRow', id: 'r1', values: { made: 'Somebody else' } }],
    })
    expect(typed.ok).toBe(false)
  })
})
