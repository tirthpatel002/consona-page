import { DatabaseSchemaError } from './schema'
import {
  assertExpected,
  checkRowWrite,
  clone,
  DatabaseNotFoundError,
  duplicateWriteIds,
  nextDatabase,
  nextRow,
  rowKey,
  type DatabaseStore,
} from './store'
import type { DatabaseChange, StoredDatabase, StoredRow } from './types'

/** In-memory adapter: for tests, previews and hosts that persist elsewhere. */
export function createMemoryDatabaseStore(now: () => number = Date.now): DatabaseStore {
  const databases = new Map<string, StoredDatabase>()
  const rows = new Map<string, Map<string, StoredRow>>()
  const counters = new Map<string, number>()
  const listeners = new Set<(change: DatabaseChange) => void>()
  const emit = (change: DatabaseChange) => {
    listeners.forEach((l) => l(change))
  }
  const wrap = <T>(fn: () => T): Promise<T> => {
    try {
      return Promise.resolve(fn())
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)))
    }
  }
  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getDatabase: (id) => wrap(() => clone(databases.get(id)) ?? null),
    putDatabase: (id, schema, options) =>
      wrap(() => {
        const current = databases.get(id) ?? null
        assertExpected(id, current, options?.expectedRevision)
        const next = nextDatabase(id, schema, current, now())
        databases.set(id, next)
        if (!rows.has(id)) rows.set(id, new Map())
        emit({ databaseId: id, rowId: null, revision: next.revision })
        return clone(next)
      }),
    removeDatabase: (id) =>
      wrap(() => {
        const had = databases.delete(id)
        rows.delete(id)
        for (const key of [...counters.keys()]) if (key.startsWith(`${id}\u0000`)) counters.delete(key)
        if (had) emit({ databaseId: id, rowId: null, revision: null })
      }),
    listDatabases: () =>
      wrap(() => [...databases.values()].map(({ id, revision, updatedAt }) => ({ id, revision, updatedAt }))),
    getRow: (databaseId, id) => wrap(() => clone(rows.get(databaseId)?.get(id)) ?? null),
    putRows: (databaseId, writes) =>
      wrap(() => {
        if (!databases.has(databaseId)) throw new DatabaseNotFoundError(databaseId)
        writes.forEach(checkRowWrite)
        const dup = duplicateWriteIds(writes)
        if (dup) throw new DatabaseSchemaError('duplicate_row', `Row "${dup}" appears twice in one write.`)
        const table = rows.get(databaseId) ?? new Map<string, StoredRow>()
        for (const write of writes)
          assertExpected(rowKey(databaseId, write.id), table.get(write.id), write.expectedRevision)
        const stamp = now()
        let seq = counters.get(`${databaseId}\u0000seq`) ?? 0
        const out = writes.map((write) => {
          const current = table.get(write.id) ?? null
          if (!current) seq += 1
          return nextRow(databaseId, write, current, seq, stamp)
        })
        counters.set(`${databaseId}\u0000seq`, seq)
        for (const row of out) table.set(row.id, row)
        rows.set(databaseId, table)
        for (const row of out) emit({ databaseId, rowId: row.id, revision: row.revision })
        return clone(out)
      }),
    removeRows: (databaseId, ids) =>
      wrap(() => {
        const table = rows.get(databaseId)
        for (const id of ids) if (table?.delete(id)) emit({ databaseId, rowId: id, revision: null })
      }),
    listRows: (databaseId) =>
      wrap(() => clone([...(rows.get(databaseId)?.values() ?? [])].sort((a, b) => a.seq - b.seq))),
    allocateUniqueId: (databaseId, propertyId) =>
      wrap(() => {
        if (!databases.has(databaseId)) throw new DatabaseNotFoundError(databaseId)
        const key = `${databaseId}\u0000uid\u0000${propertyId}`
        const next = (counters.get(key) ?? 0) + 1
        counters.set(key, next)
        return next
      }),
  }
}
