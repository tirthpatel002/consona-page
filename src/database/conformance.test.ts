// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { runDatabaseStoreConformance, type ConformanceHarness } from './conformance'
import { createIndexedDbDatabaseStore } from './indexedDbStore'
import { createMemoryDatabaseStore } from './memoryStore'

const harness = { describe, it, beforeEach, expect } as unknown as ConformanceHarness

runDatabaseStoreConformance(harness, 'memory', () => createMemoryDatabaseStore())

let n = 0
let lastName = ''
runDatabaseStoreConformance(
  harness,
  'indexedDB',
  () => {
    lastName = `conf${String(++n)}`
    return createIndexedDbDatabaseStore({ name: lastName })
  },
  () => createIndexedDbDatabaseStore({ name: lastName }),
)

describe('indexedDB stored format', () => {
  it('upgrades a record written before views existed when it is read', async () => {
    const name = 'legacy-db'
    const raw = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('databases', { keyPath: 'id' })
        req.result.createObjectStore('rows', { keyPath: 'key' }).createIndex('databaseId', 'databaseId')
        req.result.createObjectStore('counters', { keyPath: 'key' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const tx = raw.transaction('databases', 'readwrite')
    tx.objectStore('databases').put({
      id: 'old',
      revision: 3,
      createdAt: 1,
      updatedAt: 2,
      schema: {
        title: 'Old',
        dataSourceId: 'ds1',
        properties: [{ id: 'title', name: 'Name', type: 'title', config: {} }],
      },
    })
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve()
    })
    raw.close()
    const store = createIndexedDbDatabaseStore({ name })
    const found = await store.getDatabase('old')
    expect(found?.format).toBe(2)
    expect(found?.schema.views.length).toBe(1)
    expect(found?.schema.automations).toEqual([])
    expect(found?.schema.templates).toEqual([])
    expect(found?.revision).toBe(3)
    const saved = await store.putDatabase('old', found?.schema ?? ({} as never), { expectedRevision: 3 })
    expect(saved.revision).toBe(4)
  })
})
