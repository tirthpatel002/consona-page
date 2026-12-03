import { createDatabaseEngine, createIndexedDbDatabaseStore, createMemoryDatabaseStore } from '../src/database'
import { setDefaultDatabaseHost, type DatabaseHost } from '../src/database/ui'

/** The demo's databases live beside the page bodies: IndexedDB when the browser has it, memory for this tab otherwise. */
const store = typeof indexedDB === 'undefined' ? createMemoryDatabaseStore() : createIndexedDbDatabaseStore()
export const demoDatabaseHost: DatabaseHost = { store, engine: createDatabaseEngine({ store }) }
setDefaultDatabaseHost(demoDatabaseHost)
