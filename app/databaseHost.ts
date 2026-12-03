import { createElement } from 'react'
import { createDatabaseEngine, createIndexedDbDatabaseStore, createMemoryDatabaseStore } from '../src/database'
import { setDefaultDatabaseHost, type DatabaseHost } from '../src/database/ui'
import { demoPages } from './demoSession'
import { RowPage } from './RowPage'

/** The demo's databases live beside the page bodies: IndexedDB when the browser has it, memory for this tab otherwise. */
const store = typeof indexedDB === 'undefined' ? createMemoryDatabaseStore() : createIndexedDbDatabaseStore()
export const demoDatabaseHost: DatabaseHost = {
  store,
  engine: createDatabaseEngine({ store }),
  renderRowPage: (_databaseId, rowId) => createElement(RowPage, { rowId }),
  copyPageContent: async (fromPageId, toPageId) => {
    const source = await demoPages.get(fromPageId)
    if (source) await demoPages.put(toPageId, source.doc)
  },
}
setDefaultDatabaseHost(demoDatabaseHost)
