import { describe, expect, it } from 'vitest'
import { exportCsv } from './csv'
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

  it('preserves validated avatarUrl on person config and row values, rejecting unsafe schemes', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_av', title: 'Avatars' })
    const bad = await engine.edit('d_av', {
      steps: [
        {
          op: 'addProperty',
          id: 'owner',
          name: 'Owner',
          type: 'person',
          config: { people: [{ id: 'p1', name: 'Ada', avatarUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }] },
        },
      ],
    })
    expect(bad.ok).toBe(false)
    const ok = await engine.edit('d_av', {
      steps: [
        {
          op: 'addProperty',
          id: 'owner',
          name: 'Owner',
          type: 'person',
          config: {
            people: [{ id: 'p1', name: 'Ada', avatarUrl: 'https://cdn.example.com/ada.png' }],
          },
        },
        { op: 'addRow', id: 'r1', values: { title: 'Spec', owner: [{ id: 'p1', name: 'Ada' }] } },
      ],
    })
    expect(ok.ok).toBe(true)
    const row = await engine.row('d_av', 'r1')
    expect(row?.values['owner']).toEqual([{ id: 'p1', name: 'Ada', avatarUrl: 'https://cdn.example.com/ada.png' }])
  })

  it('filters and sorts person, created_by and last_edited_by properly and exports them to CSV', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        { op: 'addProperty', id: 'ct', name: 'Created', type: 'created_time' },
        { op: 'addProperty', id: 'et', name: 'Edited', type: 'last_edited_time' },
        { op: 'addRow', id: 'r1', values: { title: 'Alpha', people: [{ id: 'p-ivy', name: 'Ivy Chen' }] } },
        { op: 'addRow', id: 'r2', values: { title: 'Beta', people: [{ id: 'p-dev', name: 'Dev Shah' }] } },
        { op: 'addRow', id: 'r3', values: { title: 'Gamma', people: [] } },
      ],
    })

    // Filter by person id, name (case-insensitive), contains, is_empty
    const byId = await engine.query('d1', { filter: { property: 'people', op: 'equals', value: 'P-IVY' } })
    expect(byId.rows.map((r) => r.id)).toEqual(['r1'])

    const byName = await engine.query('d1', { filter: { property: 'people', op: 'equals', value: 'dev shah' } })
    expect(byName.rows.map((r) => r.id)).toEqual(['r2'])

    const byContains = await engine.query('d1', { filter: { property: 'people', op: 'contains', value: 'chen' } })
    expect(byContains.rows.map((r) => r.id)).toEqual(['r1'])

    const empty = await engine.query('d1', { filter: { property: 'people', op: 'is_empty' } })
    expect(empty.rows.map((r) => r.id)).toEqual(['r3'])

    const byCreator = await engine.query('d1', {
      filter: { property: 'made', op: 'equals', value: LOCAL_AUTHOR.toLowerCase() },
    })
    expect(byCreator.rows).toHaveLength(3)

    // Sort ascending by person name (Dev Shah < Ivy Chen, empty last)
    const sorted = await engine.query('d1', { view: { sorts: [{ property: 'people', direction: 'asc' }] } })
    expect(sorted.rows.map((r) => r.id)).toEqual(['r2', 'r1', 'r3'])

    // CSV export includes created_time, last_edited_time, created_by, last_edited_by, and person names
    const db = await engine.schema('d1')
    const allRows = await engine.store.listRows('d1')
    const csv = exportCsv(db.schema, allRows)
    const lines = csv.trim().split('\r\n')
    expect(lines[0]).toBe('Name,People,Created by,Last edited by,Created,Edited')
    const createdIso = new Date(allRows[0]?.createdAt ?? 0).toISOString()
    const updatedIso = new Date(allRows[0]?.updatedAt ?? 0).toISOString()
    expect(lines[1]).toBe(`Alpha,Ivy Chen,${LOCAL_AUTHOR},${LOCAL_AUTHOR},${createdIso},${updatedIso}`)
  })

  it('excludes trashed rows from query, duplicateDatabase, and rollups, and undo restores icon and trashedAt', async () => {
    const store = createMemoryDatabaseStore()
    let t = NOW
    const engine = createDatabaseEngine({ store, now: () => t++ })
    await engine.createDatabase({ id: 'tasks', title: 'Tasks' })
    await engine.createDatabase({ id: 'projects', title: 'Projects' })
    await engine.edit('tasks', {
      steps: [
        { op: 'addProperty', id: 'pts', name: 'Points', type: 'number' },
        { op: 'addRow', id: 't1', values: { title: 'Task 1', pts: 10 } },
        { op: 'addRow', id: 't2', values: { title: 'Task 2', pts: 25 } },
      ],
    })
    await engine.edit('projects', {
      steps: [
        { op: 'addProperty', id: 'rel', name: 'Tasks', type: 'relation', config: { targetDatabaseId: 'tasks' } },
        {
          op: 'addProperty',
          id: 'sum',
          name: 'Total points',
          type: 'rollup',
          config: { relation: 'rel', property: 'pts', calculation: 'sum' },
        },
        { op: 'addRow', id: 'p1', values: { title: 'Proj', rel: ['t1', 't2'] } },
      ],
    })

    // Set an icon on t1, then undo and verify icon restores cleanly.
    await engine.edit('tasks', { steps: [{ op: 'setRowIcon', id: 't1', icon: '🚀' }] })
    expect((await engine.row('tasks', 't1'))?.icon).toBe('🚀')
    await engine.edit('tasks', { steps: [{ op: 'setRowIcon', id: 't1', icon: '🔥' }] })
    expect((await engine.row('tasks', 't1'))?.icon).toBe('🔥')
    expect((await engine.undo('tasks')).ok).toBe(true)
    expect((await engine.row('tasks', 't1'))?.icon).toBe('🚀')

    // Trash t2 -> excluded from query, duplicateDatabase, and rollup sum (35 -> 10).
    await engine.edit('tasks', { steps: [{ op: 'deleteRow', id: 't2' }] })
    expect((await engine.query('tasks')).rows.map((r) => r.id)).toEqual(['t1'])
    const projRead = await engine.query('projects')
    expect(projRead.rows[0]?.values['Total points']).toBe('10')
    const dupId = await engine.duplicateDatabase('tasks', { withRows: true })
    expect((await engine.query(dupId)).rows).toHaveLength(1)

    // Undo deleteRow -> t2 is restored (trashedAt cleared) and rollup returns to 35!
    expect((await engine.undo('tasks')).ok).toBe(true)
    expect((await engine.row('tasks', 't2'))?.trashedAt ?? null).toBeNull()
    expect((await engine.query('tasks')).rows.map((r) => r.id)).toEqual(['t1', 't2'])
    expect((await engine.query('projects')).rows[0]?.values['Total points']).toBe('35')
  })
})
