import { moveLegacyBodiesIntoContainers, normalizeDocTitles, type JsonObject } from '../../src/editor/core'
import type { DatabaseSchema, RowWrite } from '../../src/database'
import { demoDatabaseHost } from '../databaseHost'
import { demoDocumentId, demoPages, demoRegistry } from '../demoSession'
import { syncedKey } from '../../src/blocks/synced'
import data from './data.json'
import { childPageDoc } from './child'
import { CHILD_PAGE_ID, CHILD_PAGE_TITLE, EXAMPLE_PAGE_TITLE, examplePageDoc } from './content'

/** The two databases the example page shows, with the ids its database blocks point at. */
const PROGRAMME = 'db_q1_programme'
const HIRING = 'db_hiring'

/**
 * The example page and its databases are written once per browser, then left alone: they are the page the
 * app opens on, so a reader can click through every block and every view without building any of it.
 * A seed version in the marker means a changed example reaches a browser that already has the old one.
 */
const SEED_VERSION = '30'
const markerKey = (pageId: string) => `page:example:${pageId}:v${SEED_VERSION}`

const alreadySeeded = (pageId: string): boolean => {
  try {
    return localStorage.getItem(markerKey(pageId)) === 'yes'
  } catch {
    return false
  }
}

let inflightSeed: Promise<void> | null = null

export function seedExamplePage(): Promise<void> {
  const pageId = demoDocumentId
  if (alreadySeeded(pageId)) return Promise.resolve()
  if (inflightSeed) return inflightSeed
  inflightSeed = runSeedExamplePage(pageId).finally(() => {
    inflightSeed = null
  })
  return inflightSeed
}

async function runSeedExamplePage(pageId: string): Promise<void> {
  const store = demoDatabaseHost.store
  // The database blocks in the page point at these ids, so the records have to exist before the body does.
  await store.putDatabase(PROGRAMME, data.databaseSchema as unknown as DatabaseSchema)
  await store.putRows(PROGRAMME, data.rows as unknown as readonly RowWrite[])
  await store.putDatabase(HIRING, data.hiringSchema as unknown as DatabaseSchema)
  await store.putRows(HIRING, data.hiringRows as unknown as readonly RowWrite[])

  if (await demoRegistry.get(pageId)) await demoRegistry.rename(pageId, EXAMPLE_PAGE_TITLE)
  else await demoRegistry.create({ id: pageId, title: EXAMPLE_PAGE_TITLE })
  await demoPages.put(
    pageId,
    normalizeDocTitles(moveLegacyBodiesIntoContainers(examplePageDoc as unknown as JsonObject)),
  )

  // The synced block reads its body from the store: both copies on the page show this one paragraph.
  await demoPages.put(syncedKey('sync-cutover-freeze'), {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'The freeze starts at 18:00 UTC on Thursday and lifts when the Thursday review signs off. Every copy of this block shows the same sentence.',
          },
        ],
      },
    ],
  } as unknown as JsonObject)

  // A child page, so the page block on the example has a real page to point at and the tree has depth.
  if (!(await demoRegistry.get(CHILD_PAGE_ID))) {
    await demoRegistry.create({ id: CHILD_PAGE_ID, title: CHILD_PAGE_TITLE, parentId: pageId })
  }
  if (!(await demoPages.get(CHILD_PAGE_ID)))
    await demoPages.put(CHILD_PAGE_ID, moveLegacyBodiesIntoContainers(childPageDoc as unknown as JsonObject))

  try {
    localStorage.setItem(markerKey(pageId), 'yes')
  } catch {
    // A browser with no storage still gets the page for this session.
  }
}
