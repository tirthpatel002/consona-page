import { addProperty, makeProperty, newDatabaseSchema } from './schema'
import { DatabaseNotFoundError, StaleRecordError, type DatabaseStore } from './store'
import type { DatabaseChange, DatabaseSchema, PropertyValue } from './types'

/** The slice of a test runner the suite needs, so a host can use vitest, jest or node:test. */
export interface ConformanceHarness {
  readonly describe: (name: string, body: () => void) => void
  readonly it: (name: string, body: () => Promise<void>) => void
  readonly beforeEach: (body: () => void) => void
  // The assertion library is the host's own; we only need these few matchers.
  readonly expect: (value: unknown) => {
    toBe(expected: unknown): void
    toEqual(expected: unknown): void
    toBeNull(): void
    toBeGreaterThan(n: number): void
    toBeInstanceOf(c: new (...args: never[]) => unknown): void
    rejects: { toBeInstanceOf(c: new (...args: never[]) => unknown): Promise<void>; toBeDefined(): Promise<void> }
  }
}

/** A schema holding one property of every storable type, used by the round-trip case. */
export function schemaWithEveryType(): DatabaseSchema {
  let schema = newDatabaseSchema('Everything')
  const add = (s: DatabaseSchema, ...args: Parameters<typeof makeProperty>) => addProperty(s, makeProperty(...args))
  schema = add(schema, 'Notes', 'text', undefined, 'text')
  schema = add(schema, 'Count', 'number', { format: 'dollar', showAs: 'bar', divideBy: 50 }, 'number')
  schema = add(
    schema,
    'Kind',
    'select',
    {
      options: [
        { id: 'a', name: 'A', color: 'red' },
        { id: 'b', name: 'B', color: 'blue' },
      ],
    },
    'select',
  )
  schema = add(
    schema,
    'Tags',
    'multi_select',
    {
      options: [
        { id: 'x', name: 'X', color: 'gray' },
        { id: 'y', name: 'Y', color: 'pink' },
      ],
    },
    'multi',
  )
  schema = add(schema, 'State', 'status', undefined, 'status')
  schema = add(schema, 'When', 'date', { includeTime: true }, 'date')
  schema = add(schema, 'Done', 'checkbox', undefined, 'check')
  schema = add(schema, 'Link', 'url', undefined, 'url')
  schema = add(schema, 'Mail', 'email', undefined, 'email')
  schema = add(schema, 'Tel', 'phone', undefined, 'phone')
  schema = add(schema, 'Attachments', 'files', undefined, 'files')
  schema = add(schema, 'Created', 'created_time', undefined, 'created')
  schema = add(schema, 'Edited', 'last_edited_time', undefined, 'edited')
  schema = add(schema, 'Key', 'unique_id', { prefix: 'T' }, 'uid')
  return schema
}

export const everyTypeValues: Readonly<Record<string, PropertyValue>> = {
  title: 'First row',
  text: 'Some "quoted" text\nwith a line break and ünïcode ✓',
  number: 12.5,
  select: 'a',
  multi: ['x', 'y'],
  status: 'in-progress',
  date: { start: '2026-12-04T09:30', end: '2026-12-05T10:00', timeZone: 'Asia/Calcutta', reminder: 30 },
  check: true,
  url: 'https://example.com/a?b=c',
  email: 'a@example.com',
  phone: '+91 98765 43210',
  files: [
    { name: 'one.png', blobId: 'blob1' },
    { name: 'two', url: 'https://example.com/two' },
  ],
  uid: 7,
}

/**
 * Registers the conformance cases for a `DatabaseStore` adapter. `make` returns a fresh, empty store each
 * call. A second call with the same arguments must be able to reach the same data when `reopen` is given.
 */
export function runDatabaseStoreConformance(
  h: ConformanceHarness,
  name: string,
  make: () => DatabaseStore,
  reopen?: (store: DatabaseStore) => DatabaseStore,
): void {
  const { describe, it, expect, beforeEach } = h
  describe(`database store conformance: ${name}`, () => {
    let store: DatabaseStore
    beforeEach(() => {
      store = make()
    })
    const seed = async (id = 'db1') => store.putDatabase(id, newDatabaseSchema('Tasks'))

    it('stores one database per id with growing revisions and a fixed createdAt', async () => {
      expect(await store.getDatabase('db1')).toBeNull()
      const first = await seed()
      expect(first.revision).toBe(1)
      const second = await store.putDatabase('db1', { ...first.schema, title: 'Renamed' })
      expect(second.revision).toBe(2)
      expect(second.createdAt).toBe(first.createdAt)
      expect((await store.getDatabase('db1'))?.schema.title).toBe('Renamed')
      await seed('db2')
      expect((await store.listDatabases()).map((d) => d.id).sort()).toEqual(['db1', 'db2'])
    })

    it('refuses an invalid schema and writes nothing', async () => {
      const bad = { ...newDatabaseSchema(), properties: [] }
      await expect(store.putDatabase('db1', bad)).rejects.toBeDefined()
      expect(await store.getDatabase('db1')).toBeNull()
    })

    it('checks the expected revision of a database', async () => {
      const first = await seed()
      await expect(store.putDatabase('db1', first.schema, { expectedRevision: 5 })).rejects.toBeInstanceOf(
        StaleRecordError,
      )
      await expect(store.putDatabase('db1', first.schema, { expectedRevision: null })).rejects.toBeInstanceOf(
        StaleRecordError,
      )
      expect((await store.putDatabase('db1', first.schema, { expectedRevision: 1 })).revision).toBe(2)
      expect((await store.putDatabase('new', first.schema, { expectedRevision: null })).revision).toBe(1)
    })

    it('returns detached copies', async () => {
      const first = await seed()
      ;(first.schema as { title: string }).title = 'mutated'
      expect((await store.getDatabase('db1'))?.schema.title).toBe('Tasks')
      const [row] = await store.putRows('db1', [{ id: 'r1', values: { title: 'hello' } }])
      ;(row?.values as Record<string, unknown>).title = 'mutated'
      expect((await store.getRow('db1', 'r1'))?.values.title).toBe('hello')
    })

    it('stores rows by page id, keeps creation order and fixed createdAt/seq', async () => {
      await seed()
      const [a, b] = await store.putRows('db1', [
        { id: 'zeta', values: { title: 'one' } },
        { id: 'alpha', values: { title: 'two' } },
      ])
      expect(a?.revision).toBe(1)
      expect((a?.seq ?? 0) < (b?.seq ?? 0)).toBe(true)
      const [again] = await store.putRows('db1', [{ id: 'zeta', values: { title: 'changed' } }])
      expect(again?.revision).toBe(2)
      expect(again?.seq).toBe(a?.seq)
      expect(again?.createdAt).toBe(a?.createdAt)
      expect((await store.listRows('db1')).map((r) => r.id)).toEqual(['zeta', 'alpha'])
      expect((await store.getRow('db1', 'alpha'))?.values).toEqual({ title: 'two' })
      expect(await store.getRow('db1', 'nope')).toBeNull()
      expect(await store.getRow('other', 'zeta')).toBeNull()
    })

    it('writes a batch of rows all or nothing', async () => {
      await seed()
      await store.putRows('db1', [{ id: 'r1', values: { title: 'one' } }])
      await expect(
        store.putRows('db1', [
          { id: 'r2', values: { title: 'new' } },
          { id: 'r1', values: { title: 'stale' }, expectedRevision: 9 },
        ]),
      ).rejects.toBeInstanceOf(StaleRecordError)
      expect((await store.listRows('db1')).map((r) => r.id)).toEqual(['r1'])
      expect((await store.getRow('db1', 'r1'))?.values.title).toBe('one')
      await expect(
        store.putRows('db1', [
          { id: 'r3', values: {} },
          { id: 'r3', values: {} },
        ]),
      ).rejects.toBeDefined()
      expect((await store.listRows('db1')).length).toBe(1)
    })

    it('checks the expected revision of a row, including "must not exist"', async () => {
      await seed()
      await store.putRows('db1', [{ id: 'r1', values: {}, expectedRevision: null }])
      await expect(store.putRows('db1', [{ id: 'r1', values: {}, expectedRevision: null }])).rejects.toBeInstanceOf(
        StaleRecordError,
      )
      expect((await store.putRows('db1', [{ id: 'r1', values: {}, expectedRevision: 1 }]))[0]?.revision).toBe(2)
    })

    it('keeps rows of different databases apart, even with the same row id', async () => {
      await seed('d1')
      await seed('d2')
      await store.putRows('d1', [{ id: 'same', values: { title: 'in one' } }])
      await store.putRows('d2', [{ id: 'same', values: { title: 'in two' } }])
      expect((await store.getRow('d1', 'same'))?.values.title).toBe('in one')
      expect((await store.getRow('d2', 'same'))?.values.title).toBe('in two')
      await store.removeRows('d1', ['same'])
      expect(await store.getRow('d1', 'same')).toBeNull()
      expect((await store.getRow('d2', 'same'))?.values.title).toBe('in two')
    })

    it('refuses rows for a database that does not exist', async () => {
      await expect(store.putRows('ghost', [{ id: 'r', values: {} }])).rejects.toBeInstanceOf(DatabaseNotFoundError)
      await expect(store.allocateUniqueId('ghost', 'p')).rejects.toBeInstanceOf(DatabaseNotFoundError)
    })

    it('removes a database with its rows and counters', async () => {
      await seed()
      await store.putRows('db1', [{ id: 'r1', values: {} }])
      expect(await store.allocateUniqueId('db1', 'uid')).toBe(1)
      expect(await store.allocateUniqueId('db1', 'uid')).toBe(2)
      await store.removeDatabase('db1')
      await store.removeDatabase('db1')
      expect(await store.getDatabase('db1')).toBeNull()
      expect(await store.getRow('db1', 'r1')).toBeNull()
      expect((await store.listRows('db1')).length).toBe(0)
      await seed()
      expect(await store.allocateUniqueId('db1', 'uid')).toBe(1)
      expect((await store.listRows('db1')).length).toBe(0)
    })

    it('hands out unique ids without repeats, per property, also when asked concurrently', async () => {
      await seed()
      const ids = await Promise.all(Array.from({ length: 12 }, () => store.allocateUniqueId('db1', 'a')))
      expect(new Set(ids).size).toBe(12)
      expect(Math.min(...ids)).toBe(1)
      expect(Math.max(...ids)).toBe(12)
      expect(await store.allocateUniqueId('db1', 'b')).toBe(1)
    })

    it('lets only one of two concurrent writers with the same expected revision win', async () => {
      await seed()
      await store.putRows('db1', [{ id: 'r1', values: { title: 'base' } }])
      const results = await Promise.allSettled([
        store.putRows('db1', [{ id: 'r1', values: { title: 'A' }, expectedRevision: 1 }]),
        store.putRows('db1', [{ id: 'r1', values: { title: 'B' }, expectedRevision: 1 }]),
      ])
      expect(results.filter((r) => r.status === 'fulfilled').length).toBe(1)
      expect((await store.getRow('db1', 'r1'))?.revision).toBe(2)
    })

    it('round-trips a database with every property type and a row using them', async () => {
      const schema = schemaWithEveryType()
      await store.putDatabase('db1', schema)
      await store.putRows('db1', [{ id: 'page1', values: everyTypeValues }])
      const database = await store.getDatabase('db1')
      expect(database?.schema).toEqual(schema)
      expect((await store.getRow('db1', 'page1'))?.values).toEqual(everyTypeValues)
    })

    it('tells subscribers about every change', async () => {
      if (!store.subscribe) return
      const seen: DatabaseChange[] = []
      const off = store.subscribe((c) => seen.push(c))
      await seed()
      await store.putRows('db1', [{ id: 'r1', values: {} }])
      await store.removeRows('db1', ['r1'])
      await store.removeDatabase('db1')
      off()
      await seed('later')
      expect(seen.map((c) => `${c.rowId ?? '-'}:${String(c.revision)}`)).toEqual(['-:1', 'r1:1', 'r1:null', '-:null'])
      expect(seen.every((c) => c.databaseId === 'db1')).toBe(true)
    })

    if (reopen) {
      it('keeps everything after the store is opened again', async () => {
        const schema = schemaWithEveryType()
        await store.putDatabase('db1', schema)
        await store.putRows('db1', [{ id: 'page1', values: everyTypeValues }])
        await store.allocateUniqueId('db1', 'uid')
        const again = reopen(store)
        expect((await again.getDatabase('db1'))?.schema).toEqual(schema)
        expect((await again.getRow('db1', 'page1'))?.values).toEqual(everyTypeValues)
        expect(await again.allocateUniqueId('db1', 'uid')).toBe(2)
        expect((await again.putRows('db1', [{ id: 'page2', values: {} }]))[0]?.seq).toBe(2)
      })
    }
  })
}
