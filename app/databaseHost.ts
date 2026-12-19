import { createElement } from 'react'
import { createDatabaseEngine, createIndexedDbDatabaseStore, createMemoryDatabaseStore } from '../src/database'
import { setDefaultDatabaseHost, type DatabaseHost } from '../src/database/ui'
import { demoPages } from './demoSession'
import { RowPage } from './RowPage'

/** The demo's databases live beside the page bodies: IndexedDB when the browser has it, memory for this tab otherwise. */
const store = typeof indexedDB === 'undefined' ? createMemoryDatabaseStore() : createIndexedDbDatabaseStore()
/** A tiny offline gazetteer so the demo can put places on the map without any third-party service. */
const DEMO_PLACES = [
  { name: 'Paris', address: 'France', lat: 48.857, lng: 2.352 },
  { name: 'Tokyo', address: 'Japan', lat: 35.682, lng: 139.692 },
  { name: 'New York', address: 'United States', lat: 40.713, lng: -74.006 },
  { name: 'Sydney', address: 'Australia', lat: -33.869, lng: 151.209 },
  { name: 'Cape Town', address: 'South Africa', lat: -33.925, lng: 18.424 },
  { name: 'London', address: 'United Kingdom', lat: 51.507, lng: -0.128 },
  { name: 'Mumbai', address: 'India', lat: 19.076, lng: 72.878 },
  { name: 'Sao Paulo', address: 'Brazil', lat: -23.551, lng: -46.633 },
]

export const demoDatabaseHost: DatabaseHost = {
  store,
  engine: createDatabaseEngine({ store }),
  lookupPlace: (query) =>
    Promise.resolve(DEMO_PLACES.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))),
  renderRowPage: (_databaseId, rowId) => createElement(RowPage, { rowId }),
  deleteRowPage: async (_databaseId, rowId) => {
    await demoPages.remove(rowId).catch(() => undefined)
  },
  copyPageContent: async (fromPageId, toPageId) => {
    const source = await demoPages.get(fromPageId)
    if (source) await demoPages.put(toPageId, source.doc)
  },
}
setDefaultDatabaseHost(demoDatabaseHost)
