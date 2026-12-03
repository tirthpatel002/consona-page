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
