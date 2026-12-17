import { describe, expect, it } from 'vitest'
import { createDatabaseEngine, type DatabaseStep } from './engine'
import { createMemoryDatabaseStore } from './memoryStore'

const NOW = Date.parse('2026-12-04T12:00:00Z')
const make = () => {
  const store = createMemoryDatabaseStore()
  let t = NOW
  const engine = createDatabaseEngine({ store, now: () => t++ })
  return { store, engine }
}

const taskSteps: DatabaseStep[] = [
  { op: 'addProperty', id: 'points', name: 'Points', type: 'number' },
  {
    op: 'addProperty',
    id: 'area',
    name: 'Area',
    type: 'select',
    config: {
      options: [
        { id: 'web', name: 'Web', color: 'blue' },
        { id: 'api', name: 'API', color: 'red' },
        { id: 'db', name: 'DB', color: 'gray' },
      ],
    },
  },
  { op: 'addProperty', id: 'state', name: 'State', type: 'status' },
  { op: 'addProperty', id: 'due', name: 'Due', type: 'date' },
  { op: 'addProperty', id: 'done', name: 'Done', type: 'checkbox' },
  { op: 'addProperty', id: 'key', name: 'Key', type: 'unique_id', config: { prefix: 'T' } },
]

async function taskDatabase(rowsCount = 0) {
  const { engine, store } = make()
  const { id } = await engine.createDatabase({ id: 'tasks', title: 'Tasks' })
  const r = await engine.edit(id, { steps: taskSteps })
  expect(r.ok).toBe(true)
  if (rowsCount) {
    const areas = ['web', 'api', 'db']
    const states = ['not-started', 'in-progress', 'done']
    const steps: DatabaseStep[] = Array.from({ length: rowsCount }, (_, i) => ({
      op: 'addRow',
      id: `row${String(i)}`,
      values: {
        title: `Task ${String(i)}`,
        points: (i * 7) % 13,
        area: areas[i % 3],
        state: states[i % 3],
        due: { start: new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10) },
        done: i % 5 === 0,
      },
    }))
    const added = await engine.edit(id, { steps })
    expect(added.ok).toBe(true)
  }
  return { engine, store, id }
}

describe('database engine: batches', () => {
  it('builds a task database and adds rows with automatic ids', async () => {
    const { engine, id } = await taskDatabase()
    const r = await engine.edit(id, {
      steps: [
        { op: 'addRow', id: 'a', values: { title: 'One', points: 3 } },
        { op: 'addRow', id: 'b', values: { title: 'Two' } },
      ],
    })
    expect(r.ok && r.rowsAdded).toEqual(['a', 'b'])
    const q = await engine.query(id)
    expect(q.total).toBe(2)
    expect(q.compact).toBe('[a] One | Points: 3 | Key: T-1\n[b] Two | Key: T-2')
  })

  it('applies a batch whole or not at all', async () => {
    const { engine, id } = await taskDatabase()
    const r = await engine.edit(id, {
      steps: [
        { op: 'addRow', id: 'ok', values: { title: 'fine' } },
        { op: 'addRow', id: 'bad', values: { points: 'not a number' } },
      ],
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0]?.code).toBe('invalid_value')
    expect((await engine.query(id)).total).toBe(0)
  })

  it('replays a request id without writing again', async () => {
    const { engine, id } = await taskDatabase()
    const req = {
      requestId: 'r1',
      steps: [{ op: 'addRow', id: 'x', values: { title: 'once' } }] satisfies DatabaseStep[],
    }
    const first = await engine.edit(id, req)
    const again = await engine.edit(id, req)
    expect(first.ok && again.ok && again.replayed).toBe(true)
    expect((await engine.query(id)).total).toBe(1)
  })

  it('refuses unknown rows, duplicate rows, the title delete and the last view delete', async () => {
    const { engine, id } = await taskDatabase()
    const code = async (step: DatabaseStep) => {
      const r = await engine.edit(id, { steps: [step] })
      return r.ok ? 'ok' : r.errors[0]?.code
    }
    expect(await code({ op: 'updateRow', id: 'nope', values: {} })).toBe('unknown_row')
    expect(await code({ op: 'removeProperty', id: 'title' })).toBe('title_required')
    const view = (await engine.schema(id)).schema.views[0]?.id ?? ''
    expect(await code({ op: 'removeView', id: view })).toBe('last_view')
    await engine.edit(id, { steps: [{ op: 'addRow', id: 'dup' }] })
    expect(await code({ op: 'addRow', id: 'dup' })).toBe('duplicate_row')
    expect(await code({ op: 'updateRow', id: 'dup', values: { key: 5 } })).toBe('read_only_property')
  })

  it('a locked database refuses schema and view edits but still takes rows', async () => {
    const { engine, id } = await taskDatabase()
    await engine.edit(id, { steps: [{ op: 'lock', locked: true }] })
    const schemaEdit = await engine.edit(id, { steps: [{ op: 'addProperty', name: 'More', type: 'text' }] })
    expect(!schemaEdit.ok && schemaEdit.errors[0]?.code).toBe('locked')
    const rowEdit = await engine.edit(id, { steps: [{ op: 'addRow', values: { title: 'still works' } }] })
    expect(rowEdit.ok).toBe(true)
    expect((await engine.edit(id, { steps: [{ op: 'lock', locked: false }] })).ok).toBe(true)
  })

  it('refuses a schema change made against an out-of-date read', async () => {
    const { engine, id } = await taskDatabase()
    const rev = (await engine.schema(id)).revision
    await engine.edit(id, { steps: [{ op: 'setTitle', title: 'Changed' }] })
    const r = await engine.edit(id, { baseRevision: rev, steps: [{ op: 'setTitle', title: 'Late' }] })
    expect(!r.ok && r.errors[0]?.code).toBe('stale')
    expect((await engine.schema(id)).schema.title).toBe('Changed')
  })

  it('removing a select option clears it from rows; removing a property drops its values and view references', async () => {
    const { engine, id } = await taskDatabase()
    await engine.edit(id, { steps: [{ op: 'addRow', id: 'a', values: { title: 'x', area: 'web', points: 4 } }] })
    const view = (await engine.schema(id)).schema.views[0]?.id ?? ''
    await engine.edit(id, {
      steps: [
        { op: 'setPropertyConfig', id: 'area', config: { options: [{ id: 'api', name: 'API', color: 'red' }] } },
        { op: 'updateView', id: view, changes: { sorts: [{ property: 'points', direction: 'asc' }] } },
      ],
    })
    expect((await engine.row(id, 'a'))?.values.area).toBeUndefined()
    await engine.edit(id, { steps: [{ op: 'removeProperty', id: 'points' }] })
    expect((await engine.row(id, 'a'))?.values.points).toBeUndefined()
    expect((await engine.schema(id)).schema.views[0]?.sorts).toEqual([])
  })

  it('changes a property type and converts the values it can', async () => {
    const { engine, id } = await taskDatabase()
    await engine.edit(id, {
      steps: [
        { op: 'addProperty', id: 'n', name: 'Notes', type: 'text' },
        { op: 'addRow', id: 'a', values: { title: 'x', n: '42' } },
        { op: 'addRow', id: 'b', values: { title: 'y', n: 'nope' } },
      ],
    })
    const r = await engine.edit(id, { steps: [{ op: 'changePropertyType', id: 'n', type: 'number' }] })
    expect(r.ok).toBe(true)
    expect((await engine.row(id, 'a'))?.values.n).toBe(42)
    expect((await engine.row(id, 'b'))?.values.n).toBeUndefined()
  })

  it('adding a unique id property numbers existing rows oldest first', async () => {
    const { engine, id } = await taskDatabase()
    await engine.edit(id, {
      steps: [
        { op: 'addRow', id: 'a' },
        { op: 'addRow', id: 'b' },
      ],
    })
    await engine.edit(id, { steps: [{ op: 'addProperty', id: 'ref', name: 'Ref', type: 'unique_id' }] })
    expect((await engine.row(id, 'a'))?.values.ref).toBe(1)
    expect((await engine.row(id, 'b'))?.values.ref).toBe(2)
  })

  it('bulk update and delete by filter', async () => {
    const { engine, id } = await taskDatabase(30)
    const filter = { property: 'area', op: 'equals', value: 'web' }
    const r = await engine.edit(id, { steps: [{ op: 'bulkUpdate', filter, values: { done: true } }] })
    expect(r.ok && r.rowsChanged.length).toBeGreaterThan(0)
    const q = await engine.query(id, { filter: { property: 'done', op: 'equals', value: false } })
    expect(q.rows.every((row) => row.values.Area !== 'Web')).toBe(true)
    await engine.edit(id, { steps: [{ op: 'bulkDelete', filter }] })
    expect((await engine.query(id)).total).toBe(20)
  })

  it('duplicates a database with or without rows', async () => {
    const { engine, id } = await taskDatabase(5)
    const bare = await engine.duplicateDatabase(id, { newId: 'copy1' })
    expect((await engine.query(bare)).total).toBe(0)
    const full = await engine.duplicateDatabase(id, { newId: 'copy2', withRows: true })
    expect((await engine.query(full)).total).toBe(5)
    const added = await engine.edit(full, { steps: [{ op: 'addRow', id: 'n' }] })
    expect(added.ok).toBe(true)
    expect((await engine.row(full, 'n'))?.values.key).toBe(6)
    expect((await engine.schema(full)).schema.dataSourceId).not.toBe((await engine.schema(id)).schema.dataSourceId)
  })

  it('manages views: add, duplicate, reorder, update with a validated filter, remove', async () => {
    const { engine, id } = await taskDatabase()
    await engine.edit(id, {
      steps: [
        { op: 'addView', id: 'board', layout: 'board' },
        { op: 'duplicateView', id: 'board', name: 'Copy' },
      ],
    })
    let views = (await engine.schema(id)).schema.views
    expect(views.map((v) => v.name)).toEqual(['Table', 'Board', 'Copy'])
    await engine.edit(id, { steps: [{ op: 'reorderView', id: 'board', toIndex: 0 }] })
    views = (await engine.schema(id)).schema.views
    expect(views[0]?.id).toBe('board')
    const bad = await engine.edit(id, {
      steps: [{ op: 'updateView', id: 'board', changes: { filter: { property: 'nope', op: 'equals', value: 1 } } }],
    })
    expect(!bad.ok && bad.errors[0]?.code).toBe('unknown_property')
    expect((await engine.edit(id, { steps: [{ op: 'removeView', id: 'board' }] })).ok).toBe(true)
  })
})

describe('database engine: undo', () => {
  it('reverses a row batch, a schema change and a delete, in turn', async () => {
    const { engine, id } = await taskDatabase()
    await engine.edit(id, { steps: [{ op: 'addRow', id: 'a', values: { title: 'keep', points: 1 } }] })
    await engine.edit(id, { steps: [{ op: 'updateRow', id: 'a', values: { points: 9 } }] })
    expect((await engine.row(id, 'a'))?.values.points).toBe(9)
    expect((await engine.undo(id)).ok).toBe(true)
    expect((await engine.row(id, 'a'))?.values.points).toBe(1)
    await engine.edit(id, { steps: [{ op: 'deleteRow', id: 'a' }] })
    // A delete is a move to the trash: the row keeps its values and undo brings it straight back.
    expect((await engine.row(id, 'a'))?.trashedAt).toEqual(expect.any(Number))
    expect((await engine.undo(id)).ok).toBe(true)
    // Undo of the trash write puts the row back among the live rows.
    expect((await engine.row(id, 'a'))?.trashedAt ?? null).toBeNull()
    await engine.edit(id, { steps: [{ op: 'removeProperty', id: 'points' }] })
    expect((await engine.undo(id)).ok).toBe(true)
    expect((await engine.schema(id)).schema.properties.some((p) => p.id === 'points')).toBe(true)
    expect((await engine.row(id, 'a'))?.values.points).toBe(1)
  })

  it('undoes an add and refuses when something changed since', async () => {
    const { engine, id, store } = await taskDatabase()
    await engine.edit(id, { steps: [{ op: 'addRow', id: 'n', values: { title: 'new' } }] })
    expect((await engine.undo(id)).ok).toBe(true)
    expect(await engine.row(id, 'n')).toBeNull()
    await engine.edit(id, { steps: [{ op: 'addRow', id: 'm', values: { title: 'mine' } }] })
    await store.putRows(id, [{ id: 'm', values: { title: 'someone else' } }])
    const r = await engine.undo(id)
    expect(!r.ok && r.errors[0]?.code).toBe('changed_since')
    expect((await engine.row(id, 'm'))?.values.title).toBe('someone else')
  })

  it('says so when there is nothing to undo', async () => {
    const { engine } = make()
    const r = await engine.undo('whatever')
    expect(!r.ok && r.errors[0]?.code).toBe('nothing_to_undo')
  })
})

describe('database engine: 1,000 rows against a reference', () => {
  it('filters, sorts, groups and calculates the same as a plain script', async () => {
    const { engine, id } = await taskDatabase(1000)
    const areas = ['web', 'api', 'db']
    const ref = Array.from({ length: 1000 }, (_, i) => ({
      i,
      points: (i * 7) % 13,
      area: areas[i % 3] as string,
      done: i % 5 === 0,
    }))
    const q = await engine.query(id, {
      view: {
        filter: {
          and: [
            { property: 'area', op: 'equals', value: 'api' },
            { property: 'points', op: 'gte', value: 6 },
          ],
        },
        sorts: [
          { property: 'points', direction: 'desc' },
          { property: 'title', direction: 'asc' },
        ],
        group: { property: 'done', hideEmpty: false, order: [], hidden: [] },
        calculations: { points: 'sum' },
      },
      limit: 5000,
    })
    const expected = ref
      .filter((r) => r.area === 'api' && r.points >= 6)
      .sort(
        (a, b) =>
          b.points - a.points || `task ${String(a.i)}`.localeCompare(`task ${String(b.i)}`, 'en', { numeric: true }),
      )
    expect(q.rows.map((r) => r.id)).toEqual(expected.map((r) => `row${String(r.i)}`))
    expect(q.calculations.points).toBe(expected.reduce((s, r) => s + r.points, 0))
    const checked = q.groups?.find((g) => g.key === 'checked')?.rowIds ?? []
    expect(checked.length).toBe(expected.filter((r) => r.done).length)
    expect((await engine.query(id, { limit: 10 })).truncated).toBe(true)
    const keys = (await engine.query(id, { limit: 5000 })).rows.map((r) => r.values.Key)
    expect(new Set(keys).size).toBe(1000)
  })
})

describe('manual row order', () => {
  const setup = async () => {
    const { engine, store } = make()
    await engine.createDatabase({ id: 'd1', title: 'Order' })
    await engine.edit('d1', {
      steps: [
        { op: 'addRow', id: 'a', values: { title: 'A' } },
        { op: 'addRow', id: 'b', values: { title: 'B' } },
        { op: 'addRow', id: 'c', values: { title: 'C' } },
      ],
    })
    const titles = async () => {
      const result = await engine.query('d1')
      return (result.compact ?? '')
        .split('\n')
        .map((line) => line.split('] ')[1]?.split(' ')[0] ?? '')
        .join('')
    }
    return { engine, store, titles }
  }

  it('moves a row before another and keeps that order in the store', async () => {
    const { engine, store, titles } = await setup()
    expect(await titles()).toBe('ABC')
    const result = await engine.edit('d1', { steps: [{ op: 'moveRow', id: 'c', before: 'a' }] })
    expect(result.ok).toBe(true)
    expect(await titles()).toBe('CAB')
    const rows = await store.listRows('d1')
    expect(rows.find((r) => r.id === 'c')?.rank).toBeDefined()
  })

  it('moves a row to the end, and a new row still lands last', async () => {
    const { engine, titles } = await setup()
    await engine.edit('d1', { steps: [{ op: 'moveRow', id: 'a', before: null }] })
    expect(await titles()).toBe('BCA')
    await engine.edit('d1', { steps: [{ op: 'addRow', id: 'd', values: { title: 'D' } }] })
    expect(await titles()).toBe('BCAD')
  })

  it('keeps the order when the gap between neighbours runs out', async () => {
    const { engine, titles } = await setup()
    for (let i = 0; i < 60; i++) {
      await engine.edit('d1', { steps: [{ op: 'moveRow', id: 'c', before: 'a' }] })
      await engine.edit('d1', { steps: [{ op: 'moveRow', id: 'c', before: 'b' }] })
    }
    const order = await titles()
    expect(order.length).toBe(3)
    expect(new Set(order.split('')).size).toBe(3)
  })

  it('gives every row in the source a rank on the first move', async () => {
    const { engine, store } = await setup()
    const before = await store.listRows('d1')
    expect(before.every((r) => r.rank === undefined)).toBe(true)
    await engine.edit('d1', { steps: [{ op: 'moveRow', id: 'c', before: 'a' }] })
    const after = await store.listRows('d1')
    expect(after.every((r) => typeof r.rank === 'number')).toBe(true)
  })

  it('refuses a move to a row that does not exist', async () => {
    const { engine } = await setup()
    const result = await engine.edit('d1', { steps: [{ op: 'moveRow', id: 'a', before: 'nope' }] })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors[0]?.code).toBe('unknown_row')
  })

  it('undoes a move', async () => {
    const { engine, titles } = await setup()
    await engine.edit('d1', { steps: [{ op: 'moveRow', id: 'c', before: 'a' }] })
    expect(await titles()).toBe('CAB')
    await engine.undo('d1')
    expect(await titles()).toBe('ABC')
  })
})

describe('row trash', () => {
  it('keeps a deleted row and its values, hides it from reads, restores it, and drops it only on delete forever', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd', title: 'D' })
    await engine.edit('d', { steps: [{ op: 'addRow', id: 'a', values: { title: 'Keep me' } }] })
    const del = await engine.edit('d', { steps: [{ op: 'deleteRow', id: 'a' }] })
    expect(del.ok).toBe(true)
    // Soft: the record is still in storage, carrying a trash time and its values.
    const stored = await store.listRows('d')
    expect(stored).toHaveLength(1)
    expect(stored[0]?.trashedAt).toEqual(expect.any(Number))
    expect(stored[0]?.values['title']).toBe('Keep me')
    // Restore brings it back with its values.
    await engine.edit('d', { steps: [{ op: 'restoreRow', id: 'a' }] })
    const restored = await store.listRows('d')
    expect(restored[0]?.trashedAt ?? null).toBeNull()
    expect(restored[0]?.values['title']).toBe('Keep me')
    // Delete forever is the only path that removes it, and it refuses a live row.
    await engine.edit('d', { steps: [{ op: 'deleteRow', id: 'a' }] })
    const forever = await engine.edit('d', { steps: [{ op: 'deleteRowForever', id: 'a' }] })
    expect(forever.ok).toBe(true)
    expect(await store.listRows('d')).toHaveLength(0)
    await engine.edit('d', { steps: [{ op: 'addRow', id: 'b', values: { title: 'Live' } }] })
    const refused = await engine.edit('d', { steps: [{ op: 'deleteRowForever', id: 'b' }] })
    expect(refused.ok).toBe(false)
  })
})
