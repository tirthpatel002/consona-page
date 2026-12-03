# Databases

A database is a set of rows. A **row is a page**: its id is the page id, its content lives in the page store
under that id, and its properties are stored beside it in the database store.

## Vocabulary

page, database, property, row, view. A database holds one data source (`dataSourceId`) in this version.

## Property types

`title` (exactly one, cannot be deleted), `text`, `number` (format, bar or ring), `select`, `multi_select`,
`status` (options in groups), `date` (range, time zone, stored reminder), `checkbox`, `url`, `email`, `phone`,
`files` (a stored blob or an http(s) link), `created_time` and `last_edited_time` (computed, never stored),
`unique_id` (allocated by the store, optional prefix, read only). At most 500 properties per database.

Types register in `propertyType(type)`: default settings, a settings parser, a value parser and an emptiness
check. Nothing else switches on the type name, so a later type (place, relation, rollup, formula) is one
registration plus its query behavior.

Values are plain JSON. Empty values are not stored. Links must be http, https, mailto or tel (or have no scheme).

## Store contract

`DatabaseStore` (`page/database`) has no knowledge of pages, editors or a browser. Anything that implements it,
a server, an app database, a test double, must pass `runDatabaseStoreConformance` (`page/database/conformance`),
which takes the host's own test runner functions. Rules: detached copies, revision-checked writes
(`StaleRecordError`), all-or-nothing `putRows`, fixed `seq`/`createdAt`, `DatabaseNotFoundError` for rows of a
missing database, a unique-id counter that never repeats.

Adapters: `createMemoryDatabaseStore`, `createIndexedDbDatabaseStore` (its own IndexedDB database, one
transaction per write, cross-tab change events through BroadcastChannel).

## Format and migration

Each stored database carries `format` (now 1). `migrateDatabase` upgrades older records on read and refuses newer
ones (`UnsupportedDatabaseFormatError`), so a record written by a newer version is never opened or overwritten.
Add a step to `MIGRATIONS` when the layout changes.

## Query and the edit engine

`query.ts` holds the pure pieces: filters per property type (AND/OR groups up to three levels), sorts, groups and calculations. `queryView` runs a view's filter, sorts and group over rows.

`engine.ts` (`createDatabaseEngine`) is the one write path for callers that want safe batches. `edit(id, { steps, requestId?, baseRevision? })` applies steps in order: title, lock, property add/rename/config/type change/remove/reorder, row add/update/delete, bulk update/delete by filter, and view add/update/duplicate/reorder/remove. A batch is checked first and either lands whole or not at all. `query` returns rows, groups, calculations and a compact text form.

Known limits:

- Undo and the request-id log live in memory per engine and are lost on reload.
- Undoing a delete restores the row at the end of the order (new sequence number).
- A batch is not one store transaction. If a store write fails midway the engine writes back the earlier state on a best-effort basis.
- A locked database refuses schema and view edits. Rows stay editable.

## Database block and views (UI)

`src/blocks/database` is the page block (`databasePlugin`). It stores only a `databaseId`; a fresh id makes an empty database on first view. The block reads its host from `DatabaseHostProvider` or `setDefaultDatabaseHost` (src/database/ui). A host is `{ engine, store, renderRowPage?, openRowPage? }`; the demo app sets one up in `app/databaseHost.ts` (IndexedDB, or memory when the browser has none).

What the table and list views do today:

- View tabs: add table or list, rename (double click), reorder (Alt+Left/Right), duplicate, delete.
- Table: cell editors for every property type, add/rename/retype/delete/hide/reorder properties (Properties panel), column resize (drag or arrow keys) and drag-reorder, freeze columns, wrap cells, vertical lines, select-option editing, per-column calculations, row select with bulk set and bulk delete.
- Filter and sort panels edit a personal overlay. "Save for everyone" writes them to the view. Nested filters made through the engine are kept and shown as such; the panel edits flat AND lists.
- Group by any property (hide empty, date grouping), conditional color (row or cell rules), search (shown from 3 rows), lock.
- Rows open as a side peek, center peek or full page (per view). The peek shows editable properties and the row's page body when the host supplies `renderRowPage`.

Limits in this version:

- Manual row drag order is not stored; rows follow sort or creation order.
- Long tables render every row. Virtualization is part of the hardening phase.
- Layouts other than table and list are in the data model and arrive in later phases.
- Without `renderRowPage` a peek shows properties only. The demo app supplies one (app/RowPage.tsx): the row body is a page saved under the row id.

Browser check: `npm run test:e2e` starts the dev server and drives the real UI (Chrome, via puppeteer-core), writing screenshots to `$SHOTS` (default /tmp/shots).
