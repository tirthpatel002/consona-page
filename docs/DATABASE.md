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
- Filter and sort panels edit a personal overlay. "Save for everyone" writes them to the view. The filter panel edits the whole tree: a top level that matches All or Any, plus nested And/Or groups up to three levels (see docs/BEHAVIOUR.md).
- Group by any property (hide empty, date grouping), conditional color (row or cell rules), search (shown from 3 rows), lock.
- Rows open as a side peek, center peek or full page (per view). The peek shows editable properties and the row's page body when the host supplies `renderRowPage`.

Limits in this version:

- Manual row order is stored per row as `rank`: drag a row in an unsorted, ungrouped table view and the
  engine's `moveRow` step writes one rank, or renumbers the source when the gap between neighbours runs
  out. The first move in a source gives every row the rank it already had by creation order, so no source
  is half ranked and older records need no migration. Rows without a rank follow creation order.
- Long tables render through a window (`WINDOW_FROM` in `views.tsx`): above that many rows the table draws
  a spacer for the rows above and below the viewport instead of every row.
- Layouts other than table and list are in the data model and arrive in later phases.
- Without `renderRowPage` a peek shows properties only. The demo app supplies one (app/RowPage.tsx): the row body is a page saved under the row id.

Browser check: `npm run test:e2e` starts the dev server and drives the real UI (Chrome, via puppeteer-core), writing screenshots to `$SHOTS` (default /tmp/shots).

## Everyday UX

No native-looking form controls. Every dropdown uses the shared `Select` (`ui/select.tsx`): a soft trigger that opens a portaled floating card with search on long lists and full keyboard support. Every date field uses `DateInput` (`ui/dateInput.tsx`): a month grid with Today and Clear, plus a time field for date-time properties. Checkboxes are restyled in CSS. Portaled cards never close the panel they were opened from.

- Add a view from one popover (10 layouts with icons and plain descriptions). Tabs have icons and a menu (Rename, Duplicate view, Delete view).
- Toolbar: Filter, Sort and Group open floating popovers; Properties, View settings, Templates and lock are icon buttons with tooltips. Escape or an outside click closes a popover.
- Table: click a column header for rename, sort, insert left/right, hide, wrap and delete. The "+" after the last column adds a property from plain types. "New page" sits under the rows. The row checkbox shows on hover.
- Select and multi-select cells: type a name and press Enter to pick or create a colored tag (new tags take the next color).
- Board: tinted columns, hover lift, "Drop cards here" hint, per-column "+ New". Timeline: hover the empty row to see the day, click to add an item there. Charts show a tooltip bubble and grow in (animation respects reduced motion).
- Empty databases show a friendly empty state with a "+ New page" button. Filter operators read as words.

## Formulas, relations and rollups (phase 4)

- **Formula** (`formula`): config `{ expression, resultType }` with `resultType` one of text, number, checkbox, date. The expression is parsed by our own parser (`src/database/formula/parser.ts`) and run by `eval.ts`. Nothing is evaluated as code. A run has a step limit, a list-size limit, and regular expressions are restricted (short, no back-references, no lookaround, no quantified groups). Syntax follows Formulas 2.0: `prop("Name")`, operators, `if`, `ifs`, `let`, `lets`, list functions with `current` and `index`, and the function library in `eval.ts` (each function has an example test in `eval.test.ts`). A date range is a two-item list of dates. `style` and `unstyle` return plain text (no rich text in a cell). `link` returns `label (url)`.
- **Relation** (`relation`): config `{ targetDatabaseId, reverseId, limitOne }`. Values are row ids. With a `reverseId` the partner property is created in the target database (or in the same one for a self relation) and `relations.ts` mirrors every change after a batch commits: edits, row deletes, and removing the property. Limit: the mirror runs after the batch is stored, so a store failure between the two leaves the partner stale until the next edit of those rows. One-way relations keep dangling ids when the target row is deleted; they are skipped on display.
- **Rollup** (`rollup`): config `{ relation, property, calculation }`. The property may be a formula of the related database. Depth of nested computed lookups is 4.
- **Computed resolution** (`computed.ts`): `resolveComputed` turns these three types into plain columns and rows before a view is queried, so filters, sorts, groups and calculations need no special cases. Stored rows never contain formula or rollup values. A formula error leaves the cell empty and is shown as "Error" with the message as a tooltip. `engine.query` uses it too.
- **Board** groups by a select, status or checkbox property. A card moves by drag or by the picker on the card; either sets the property value. **Gallery** shows cards with an optional cover from a files property and a small, medium or large size. Both are options of a view (`options.cardSize`, `options.cover`).
- **Linked view**: the `linked_database` block (`src/blocks/database/linked.tsx`) stores `{ databaseId, viewId }`, opens on that view and reports view changes back into the block. The page cover as a card cover is not available because page covers live in the page store, not the database store.

## Calendar view (phase 5)

`calendar` layout: month or week grid over a date property (`options.dateProperty`, default the first date property; `options.mode` is `month` or `week`; `options.weekStart` 0 or 1). A date range covers every day it spans. A card moves by drag (the range keeps its length and time of day), "+" on a day creates a row with that date, and rows without a date are listed under "No date" with a date input. Days are UTC calendar days, so "today" follows UTC. Pure layout and move logic is in `ui/calendarModel.ts`.

## Timeline view (phase 5)

`timeline` layout: one bar per row over a date property (a range is the bar, a single date is one day). Zoom is `options.zoom` (`day`, `week`, `month`). Drag a bar to move it, drag its edges to resize (bars under 40px have no edge handles), or focus it and use the arrow keys to move by a day. Moves write the date back, keeping the time of day. Rows without a date are listed under "No date". Layout maths is in `ui/timelineModel.ts`. Sub-items and dependency arrows are separate items of this phase.

## Sub-items, dependencies and places (phase 5)

- **Sub-items**: a self relation with "limit to one" is the parent link (add it in Properties with the database itself as the target; two-way gives the children property). Turn on "Sub-items" in View settings of a table view to nest rows under parents with expand and collapse and a "+ Sub" action. A row whose parent is filtered out shows at the top level; cycles cannot hide rows. Nesting applies to ungrouped table views. Maths in `ui/nestModel.ts`.
- **Dependencies**: any relation can be read as "blocked by". Pick it in View settings of a timeline view. An arrow runs from the end of the blocker to the start of the blocked item; it is dashed red when the blocked item starts before the blocker ends. Links are drawn between rows that have dates.
- **Place** (`place`): value `{ name, address?, lat?, lng? }`; latitude and longitude come together and are range checked. Filters and sorts use the name and address as text. The host may provide `lookupPlace(query)` on the `DatabaseHost` (a geocoder it chooses); the cell then shows a Find button that offers matches. Without it a place holds the typed name. No network call is made by this package.

## Chart, map, form and dashboard views (phase 6)

- **Chart** (`chart`): five types (`options.chartType`: `bar`, `hbar`, `line`, `donut`, `number`), drawn as SVG. The axis comes from the view's group and sub-group (Group tab; sub-group caps the series). The value is a row count or a calculation of a number property (`options.valueProperty`, `options.aggregate`: sum, average, median, min, max). Caps: 200 groups and 50 sub-groups; beyond that the chart shows the first ones and says so. Charts are read-only. Data maths in `ui/chartModel.ts`.
- **Map** (`map`): pins for rows whose place property (`options.mapProperty`, default the first place property) has coordinates, on a simple equirectangular plot with no tiles or external services. At most 100 pins; the rest are counted. Places without coordinates are listed below and open their row. Maths in `ui/mapModel.ts`.
  - Optional tile map: set `renderMap` on the DatabaseHost, for example `interfaceMapSlot({ Map, MapMarker, MarkerPin }, { style })` with components from `@consona/interface-map` (maplibre-gl peer, CARTO free tiles by default). The page core has no map dependency; without `renderMap` the SVG plot above is drawn.
- **Form** (`form`): a builder stored in the view's options (`options.form`): questions bound to properties (the editable types: title, text, number, select, multi-select, status, date, checkbox, url, email, phone, place), each with optional description, required flag and a conditional show-if rule on another question's answer, plus the submit label and the submitted-screen text. Fill mode submits through the store (`addRow`), so a submission is a row. Hosting a public form URL is the host's job. Model in `ui/formModel.ts`.
- **Dashboard** (`dashboard`): widgets stored in the view's options (`options.widgets`), each a database plus an optional pinned view at a row height (short 240px, medium 400px, tall 560px). A widget renders the full database view, so a chart, a board and a table from two databases can sit side by side and update when a row changes (each widget subscribes to the store). Edit mode adds, retargets, resizes and removes widgets. Dashboards cannot nest: a dashboard inside a dashboard shows a note. The nested view renders through a registered slot (`nestedDatabaseView` in `ui/host.tsx`) so the modules do not import each other. Model in `ui/dashboardModel.ts`.

## Templates, buttons and automations

- Database templates hold property values and a page body stored under the template id. The New menu lists templates; the default template applies to plain New. `engine.instantiateTemplate` creates the row; the host copies the body with `DatabaseHost.copyPageContent`.
- A button property runs an action list. Local steps (`addRowTo`, set values, lock) run in the engine. External steps call `host.runExternalAction`, which the host fills. Recurring triggers need a host scheduler that calls `engine.runAutomation`.
- Variables in action values use `{{Property}}`, matched by name or id.

## CSV

`exportCsv(schema, rows)` writes RFC 4180 CSV with property names as the header and plain-text values (select names, not ids). The Settings panel has an "Export as CSV" button. `importCsv(text, title)` returns a new schema (first column is the title, others are text properties) and row values. There is no import dialog yet; hosts call the helper and insert rows through the engine.

## Known limits

- Custom page layout for a database is not built.
- A daily date is stored as a calendar day with no zone. Relative filters and the calendar's today follow
  `QueryContext.timeZone` (the browser's zone in the app), so "today" is right; a date-time typed without a
  zone is read as UTC.
