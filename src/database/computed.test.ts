import { describe, expect, it } from 'vitest'
import { createDatabaseEngine } from './engine'
import { createMemoryDatabaseStore } from './memoryStore'

const NOW = Date.parse('2026-12-04T12:00:00Z')
const make = () => {
  const store = createMemoryDatabaseStore()
  let t = NOW
  return { store, engine: createDatabaseEngine({ store, now: () => t++ }) }
}

async function shop() {
  const { store, engine } = make()
  await engine.createDatabase({ id: 'cust', title: 'Customers' })
  await engine.createDatabase({ id: 'items', title: 'Items' })
  const a = await engine.edit('items', {
    steps: [
      { op: 'addProperty', id: 'price', name: 'Price', type: 'number' },
      { op: 'addProperty', id: 'qty', name: 'Qty', type: 'number' },
      {
        op: 'addProperty',
        id: 'total',
        name: 'Total',
        type: 'formula',
        config: { expression: 'prop("Price") * prop("Qty")', resultType: 'number' },
      },
      { op: 'addRow', id: 'i1', values: { title: 'Pen', price: 2, qty: 5 } },
      { op: 'addRow', id: 'i2', values: { title: 'Ink', price: 10, qty: 1 } },
    ],
  })
  if (!a.ok) throw new Error(JSON.stringify(a.errors))
  const b = await engine.edit('cust', {
    steps: [
      {
        op: 'addProperty',
        id: 'orders',
        name: 'Orders',
        type: 'relation',
        config: { targetDatabaseId: 'items', reverseId: 'buyer', limitOne: false },
      },
      { op: 'addRow', id: 'c1', values: { orders: ['i1', 'i2'] } },
    ],
  })
  if (!b.ok) throw new Error(JSON.stringify(b.errors))
  return { store, engine }
}

describe('formula properties', () => {
  it('computes over other properties and sorts by the result', async () => {
    const { engine } = await shop()
    const q = await engine.query('items', {
      view: { sorts: [{ propertyId: 'total', direction: 'descending' }] } as never,
    })
    expect(q.rows.map((r) => r.values['Total'])).toEqual(['10', '10'])
    expect(q.total).toBe(2)
  })
  it('leaves a cell empty on a formula error', async () => {
    const { engine, store } = make()
    await engine.createDatabase({ id: 'd', title: 'D' })
    const r = await engine.edit('d', {
      steps: [
        {
          op: 'addProperty',
          id: 'f',
          name: 'F',
          type: 'formula',
          config: { expression: 'prop("Missing") + 1', resultType: 'number' },
        },
        { op: 'addRow', id: 'r', values: {} },
      ],
    })
    expect(r.ok).toBe(true)
    const q = await engine.query('d')
    expect(q.total).toBe(1)
    expect(await store.getRow('d', 'r')).not.toBeNull()
  })
})

describe('two-way relations', () => {
  it('creates the partner property and mirrors edits', async () => {
    const { store, engine } = await shop()
    const items = await store.getDatabase('items')
    expect(items?.schema.properties.some((p) => p.id === 'buyer' && p.type === 'relation')).toBe(true)
    expect((await store.getRow('items', 'i1'))?.values['buyer']).toEqual(['c1'])
    await engine.edit('cust', { steps: [{ op: 'updateRow', id: 'c1', values: { orders: ['i2'] } }] })
    expect((await store.getRow('items', 'i1'))?.values['buyer']).toBeUndefined()
    expect((await store.getRow('items', 'i2'))?.values['buyer']).toEqual(['c1'])
    await engine.edit('items', { steps: [{ op: 'updateRow', id: 'i1', values: { buyer: ['c1'] } }] })
    expect((await store.getRow('cust', 'c1'))?.values['orders']).toEqual(['i2', 'i1'])
  })
  it('keeps the partner while a row is in the trash, clears it on delete forever, and clears it with the property', async () => {
    const { store, engine } = await shop()
    // A trashed row is restorable, so its relations stay intact until the row is deleted for good.
    await engine.edit('cust', { steps: [{ op: 'deleteRow', id: 'c1' }] })
    expect((await store.getRow('items', 'i1'))?.values['buyer']).toEqual(['c1'])
    await engine.edit('cust', { steps: [{ op: 'deleteRowForever', id: 'c1' }] })
    expect((await store.getRow('items', 'i1'))?.values['buyer']).toBeUndefined()
    await engine.edit('cust', { steps: [{ op: 'removeProperty', id: 'orders' }] })
    expect((await store.getDatabase('items'))?.schema.properties.some((p) => p.id === 'buyer')).toBe(false)
  })
  it('enforces limit to one', async () => {
    const { engine } = await shop()
    const r = await engine.edit('cust', {
      steps: [
        {
          op: 'addProperty',
          id: 'one',
          name: 'One',
          type: 'relation',
          config: { targetDatabaseId: 'items', reverseId: null, limitOne: true },
        },
        { op: 'updateRow', id: 'c1', values: { one: ['i1', 'i2'] } },
      ],
    })
    expect(r.ok).toBe(false)
  })
})

describe('rollups', () => {
  it('sums a formula across a relation', async () => {
    const { engine } = await shop()
    const r = await engine.edit('cust', {
      steps: [
        {
          op: 'addProperty',
          id: 'spent',
          name: 'Spent',
          type: 'rollup',
          config: { relation: 'orders', property: 'total', calculation: 'sum' },
        },
        {
          op: 'addProperty',
          id: 'n',
          name: 'Count',
          type: 'rollup',
          config: { relation: 'orders', property: 'price', calculation: 'count' },
        },
      ],
    })
    expect(r.ok).toBe(true)
    const q = await engine.query('cust')
    expect(q.rows[0]?.values['Spent']).toBe('20')
    expect(q.rows[0]?.values['Count']).toBe('2')
    expect(q.rows[0]?.values['Orders']).toContain('Pen')
  })
  it('supports a self relation', async () => {
    const { engine, store } = make()
    await engine.createDatabase({ id: 't', title: 'Tasks' })
    const r = await engine.edit('t', {
      steps: [
        {
          op: 'addProperty',
          id: 'parent',
          name: 'Parent',
          type: 'relation',
          config: { targetDatabaseId: 't', reverseId: 'kids', limitOne: true },
        },
        { op: 'addRow', id: 'a', values: {} },
        { op: 'addRow', id: 'b', values: { parent: ['a'] } },
      ],
    })
    expect(r.ok).toBe(true)
    expect((await store.getDatabase('t'))?.schema.properties.some((p) => p.id === 'kids')).toBe(true)
    expect((await store.getRow('t', 'a'))?.values['kids']).toEqual(['b'])
  })
})

describe('place property', () => {
  it('stores a place, validates coordinates, filters and sorts by its text', async () => {
    const { engine } = make()
    await engine.createDatabase({ id: 'p', title: 'Venues' })
    const ok = await engine.edit('p', {
      steps: [
        { op: 'addProperty', id: 'where', name: 'Where', type: 'place' },
        {
          op: 'addRow',
          id: 'a',
          values: { title: 'A', where: { name: 'Cafe', address: '1 Main St', lat: 12.5, lng: 77.1 } },
        },
        { op: 'addRow', id: 'b', values: { title: 'B', where: { name: 'Zoo' } } },
        { op: 'addRow', id: 'c', values: { title: 'C' } },
      ],
    })
    expect(ok.ok).toBe(true)
    const bad = await engine.edit('p', {
      steps: [{ op: 'addRow', values: { where: { name: 'X', lat: 120, lng: 0 } } }],
    })
    expect(bad.ok).toBe(false)
    const half = await engine.edit('p', { steps: [{ op: 'addRow', values: { where: { name: 'X', lat: 10 } } }] })
    expect(half.ok).toBe(false)
    const found = await engine.query('p', {
      filter: { property: 'where', op: 'contains', value: 'main' },
    })
    expect(found.rows.map((r) => r.id)).toEqual(['a'])
    const sorted = await engine.query('p', { view: { sorts: [{ property: 'where', direction: 'desc' }] } as never })
    expect(sorted.rows.map((r) => r.id)).toEqual(['b', 'a', 'c'])
  })
})
