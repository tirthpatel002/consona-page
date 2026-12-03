# Migration notes

## Stored formats

- Pages: `FORMAT_VERSION` in `src/editor/core/store/format.ts`. Older pages migrate on read. A page saved by a newer version is refused with a clear error and is never rewritten.
- Databases: `DATABASE_FORMAT` and `MIGRATIONS` in `src/database/schema.ts`. Same rule: migrate forward on read, refuse newer.
- Phase 7 added optional fields only (automations, templates, button properties). Existing databases open unchanged and gain empty lists.

## Host responsibilities

- External button actions call `host.runExternalAction`. Without it they report "not available" and do nothing.
- Recurring automations need a host scheduler that calls `engine.runAutomation`. Nothing runs in the background by itself.
- Template page bodies are copied by `DatabaseHost.copyPageContent`. Hosts without it get a row with values but an empty body.
- Synced block content is stored under the page-store key `synced:<id>`. Keep that prefix out of page listings if your store shows every key.
- Public form URLs are the host's job; the form view only writes rows to the store.

## Limits

- Tables with 300 or more rows render a window of rows (fixed 34px row height). Wrapped cells and grouped tables render in full.
- Only Chrome is covered by the browser e2e. Firefox and WebKit were not run.
- CSV import is a helper (`importCsv`), with no import dialog. Custom page layout for a database is not built.
- Publishing, license and final package name are not chosen. See RELEASING.md.
