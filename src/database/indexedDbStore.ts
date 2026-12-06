import { asStorageError } from '../editor/core/store/format'
import { DatabaseSchemaError, migrateDatabase, type RawDatabase } from './schema'
import {
  assertExpected,
  checkRowWrite,
  DatabaseNotFoundError,
  duplicateWriteIds,
  nextDatabase,
  nextRow,
  rowKey,
  type DatabaseStore,
} from './store'
import type { DatabaseChange, StoredDatabase, StoredRow } from './types'

export interface IndexedDbDatabaseStoreOptions {
  /** IndexedDB database name. Default "page-databases". */
  readonly name?: string
  readonly now?: () => number
}

/** Bump when the object layout changes and add a step to `upgrade`. */
export const DATABASE_IDB_VERSION = 1
const DATABASES = 'databases'
const ROWS = 'rows'
const COUNTERS = 'counters'

interface RowRecord extends StoredRow {
  readonly key: string
}
interface CounterRecord {
  readonly key: string
  readonly value: number
}

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })

const finished = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })

function upgrade(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    db.createObjectStore(DATABASES, { keyPath: 'id' })
    db.createObjectStore(ROWS, { keyPath: 'key' }).createIndex('databaseId', 'databaseId')
    db.createObjectStore(COUNTERS, { keyPath: 'key' })
  }
}

const toRow = ({ key: _key, ...row }: RowRecord): StoredRow => row
const asDatabase = (raw: unknown): StoredDatabase => migrateDatabase(raw as RawDatabase) as unknown as StoredDatabase

/** Databases and rows in IndexedDB. Every write is one transaction: revision checks and writes commit together. */
export function createIndexedDbDatabaseStore(options: IndexedDbDatabaseStoreOptions = {}): DatabaseStore {
  const { name = 'page-databases', now = Date.now } = options
  let opened: Promise<IDBDatabase> | null = null
  const listeners = new Set<(change: DatabaseChange) => void>()
  let channel: BroadcastChannel | null = null
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(`database-store:${name}`)
    channel.onmessage = (event: MessageEvent<unknown>) => {
      const change = event.data as DatabaseChange | null
      if (change && typeof change.databaseId === 'string') listeners.forEach((l) => l(change))
    }
  }
  const emit = (change: DatabaseChange) => {
    listeners.forEach((l) => l(change))
    try {
      channel?.postMessage(change)
    } catch {
      // A closed channel must not fail a write that already succeeded.
    }
  }
  const open = (): Promise<IDBDatabase> => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, DATABASE_IDB_VERSION)
      req.onupgradeneeded = (event) => upgrade(req.result, event.oldVersion)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('Could not open the database store'))
      req.onblocked = () => reject(new Error('The database store is blocked by another tab'))
    })
    opened.catch(() => {
      opened = null
    })
    return opened
  }

  /** Runs `work` in one readwrite transaction. A throw inside aborts it and nothing is written. */
  const transact = async <T>(stores: string[], work: (tx: IDBTransaction) => Promise<T>): Promise<T> => {
    const db = await open()
    const tx = db.transaction(stores, 'readwrite')
    const committed = finished(tx)
    committed.catch(() => undefined)
    let result: T
    try {
      result = await work(tx)
    } catch (error) {
      try {
        tx.abort()
      } catch {
        // Already finished.
      }
      await committed.catch(() => undefined)
      throw error
    }
    try {
      await committed
    } catch (error) {
      throw asStorageError(error)
    }
    return result
  }

  const bump = async (tx: IDBTransaction, key: string): Promise<number> => {
    const store = tx.objectStore(COUNTERS)
    const current = (await request(store.get(key))) as CounterRecord | undefined
    const value = (current?.value ?? 0) + 1
    store.put({ key, value } satisfies CounterRecord)
    return value
  }

  return {
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async getDatabase(id) {
      const db = await open()
      const found = (await request(db.transaction(DATABASES).objectStore(DATABASES).get(id))) as unknown
      return found ? asDatabase(found) : null
    },
    async putDatabase(id, schema, putOptions) {
      const next = await transact([DATABASES], async (tx) => {
        const store = tx.objectStore(DATABASES)
        const raw = (await request(store.get(id))) as unknown
        const current = raw ? asDatabase(raw) : null
        assertExpected(id, current, putOptions?.expectedRevision)
        const record = nextDatabase(id, schema, current, now())
        store.put(record)
        return record
      })
      emit({ databaseId: id, rowId: null, revision: next.revision })
      return next
    },
    async removeDatabase(id) {
      const had = await transact([DATABASES, ROWS, COUNTERS], async (tx) => {
        const existing = await request(tx.objectStore(DATABASES).getKey(id))
        tx.objectStore(DATABASES).delete(id)
        const rowKeys = await request(tx.objectStore(ROWS).index('databaseId').getAllKeys(IDBKeyRange.only(id)))
        for (const key of rowKeys) tx.objectStore(ROWS).delete(key)
        const counters = tx.objectStore(COUNTERS)
        const lower = `${id}\u0000`
        const keys = await request(counters.getAllKeys(IDBKeyRange.bound(lower, `${lower}\uffff`)))
        for (const key of keys) counters.delete(key)
        return existing !== undefined
      })
      if (had) emit({ databaseId: id, rowId: null, revision: null })
    },
    async listDatabases() {
      const db = await open()
      const all = (await request(db.transaction(DATABASES).objectStore(DATABASES).getAll())) as unknown[]
      return all.map(asDatabase).map(({ id, revision, updatedAt }) => ({ id, revision, updatedAt }))
    },
    async getRow(databaseId, id) {
      const db = await open()
      const found = (await request(db.transaction(ROWS).objectStore(ROWS).get(rowKey(databaseId, id)))) as
        RowRecord | undefined
      return found ? toRow(found) : null
    },
    async putRows(databaseId, writes) {
      writes.forEach(checkRowWrite)
      const dup = duplicateWriteIds(writes)
      if (dup) throw new DatabaseSchemaError('duplicate_row', `Row "${dup}" appears twice in one write.`)
      const out = await transact([DATABASES, ROWS, COUNTERS], async (tx) => {
        if ((await request(tx.objectStore(DATABASES).getKey(databaseId))) === undefined)
          throw new DatabaseNotFoundError(databaseId)
        const rows = tx.objectStore(ROWS)
        const existing = await Promise.all(
          writes.map(
            async (w) => ((await request(rows.get(rowKey(databaseId, w.id)))) as RowRecord | undefined) ?? null,
          ),
        )
        writes.forEach((w, i) => assertExpected(rowKey(databaseId, w.id), existing[i], w.expectedRevision))
        const stamp = now()
        const result: StoredRow[] = []
        for (const [i, write] of writes.entries()) {
          const current = existing[i] ?? null
          const seq = current ? current.seq : await bump(tx, `${databaseId}\u0000seq`)
          const row = nextRow(databaseId, write, current ? toRow(current) : null, seq, stamp)
          rows.put({ ...row, key: rowKey(databaseId, write.id) } satisfies RowRecord)
          result.push(row)
        }
        return result
      })
      for (const row of out) emit({ databaseId, rowId: row.id, revision: row.revision })
      return out
    },
    async removeRows(databaseId, ids) {
      const removed = await transact([ROWS], async (tx) => {
        const gone: string[] = []
        for (const id of ids) {
          const key = rowKey(databaseId, id)
          if ((await request(tx.objectStore(ROWS).getKey(key))) !== undefined) {
            tx.objectStore(ROWS).delete(key)
            gone.push(id)
          }
        }
        return gone
      })
      for (const id of removed) emit({ databaseId, rowId: id, revision: null })
    },
    async listRows(databaseId) {
      const db = await open()
      const all = (await request(
        db.transaction(ROWS).objectStore(ROWS).index('databaseId').getAll(IDBKeyRange.only(databaseId)),
      )) as RowRecord[]
      return all.map(toRow).sort((a, b) => a.seq - b.seq)
    },
    async allocateUniqueId(databaseId, propertyId) {
      return transact([DATABASES, COUNTERS], async (tx) => {
        if ((await request(tx.objectStore(DATABASES).getKey(databaseId))) === undefined)
          throw new DatabaseNotFoundError(databaseId)
        return bump(tx, `${databaseId}\u0000uid\u0000${propertyId}`)
      })
    },
  }
}
