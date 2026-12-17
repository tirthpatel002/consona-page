# Quality gates

Eleven parameters, one section each. Every section states how we meet it and names the test or the measured
number that proves it. Where we do not meet it, the section says so instead of leaving it out. Anything not
measured is marked **unmeasured**, and a gate with an unmeasured part is not a pass.

Last measured: 2026-12-17, on `feat/parity-pass-2`.

## 1. Security on every hop

Met at the boundaries that touch user content.

- Pasted HTML is sanitised: `src/plugins/export/safeUrls.ts` (`sanitizePastedHtml`), proved by
  `sanitizePasted.test.ts`, `hostilePaste.test.ts` and `activeContent.test.ts`.
- URLs are gated on the way in and on the way out: `src/editor/core/safeUrl.ts` (`isSafeUrl`,
  `isSafeMediaSource`) with `safeUrl.test.ts`, and link marks are re-checked before a save in
  `src/editor/engine/engine.ts`.
- No `eval`, no `new Function`, no `dangerouslySetInnerHTML` anywhere in `src` or `app` (grep, 2026-12-17).
- Uploads are type-checked by the media plugin's host file store; a refused file shows its limit and inserts
  nothing (`src/plugins/media/index.tsx`).

**Unmeasured:** a third-party dependency audit, and CSP headers for a hosted deployment.

## 2. Speed

**Not met.** There is no typing-latency budget and no measurement of it on a long page, so speed cannot be
claimed. What does exist is one scale test: `src/database/ui/bigTable.test.tsx` mounts a 10k-row table with a
windowed body and a time budget.

Next: a measured budget for a keystroke in a 1000-block page, in the test suite, with the number written here.

## 3. Reliability

Met for saving; not met for undo.

- Every background write is tracked and a failure is reported rather than swallowed:
  `src/editor/core/store/sidecarStorage.ts` (`flush`, `retry`, `onWriteError`), proved by
  `sidecarStorage.test.ts`.
- A newer document format is refused and the file is kept, never overwritten: `src/editor/core/store/format.test.ts`.
- A storage quota failure rejects with `StorageQuotaError` and leaves the previous copy and revision in place:
  same file.
- An embed whose frame never loads collapses to its link with a message (`src/blocks/embed/EmbedBlock.tsx`,
  `EMBED_LOAD_TIMEOUT_MS`), proved by `embed.test.tsx`. Known limit, also in CONTRIBUTING: a frame that fires
  `load` while showing Chrome's own error page cannot be detected from inside the page.

**Not met:** the undo stack does not survive a reload. Version history does, but undo does not.

## 4. Robustness

Partly met.

- A very long word is only handled in one stylesheet (`src/database/ui/database.css`, `overflow-wrap: anywhere`).
  The editor body has no such rule, so a long unbroken string is **unmeasured** and likely to overflow.
- A huge paste is bounded by the sanitizer but has no size budget.
- A malformed markdown file through the import path is **unverified**; the paste boundary has tests, the import
  path does not.
- A dead URL: `EmbedBlock` refuses a non-address at input and shows its link when the frame fails.
- An empty database: renders its empty state (read, not exercised).

## 5. Extensibility

Partly met, and the gap is the container.

- A props-only block is a single file plus one registry line: `src/editor/core/block/defineBlock.ts` takes a
  schema, a template and a render function, and adding one touches no existing block.
- **Not met for containers:** nothing in `src/blocks` can hold child blocks. `defineBlock` is props-and-JSON
  only, so toggles and callouts hold a single text body. `src/plugins/columns/extensions.ts` is the only
  container in the tree, and it is a bespoke plugin rather than a shared primitive.

Next: one `defineContainerBlock` primitive beside `defineBlock`, with the toggle as its first consumer and the
callout as its second, so a third container does not mean a third copy.

## 6. Scalability

Partly met and partly unmeasured.

- Measured: a 10k-row database mounts a windowed table inside a time budget (`bigTable.test.tsx`).
- **Unmeasured:** a 1000-block page. No test builds one and no number exists for typing or scrolling in one.
- Search stops at 500 pages per query and says so (`src/editor/core/store/search.ts`, `truncated`).

## 7. Universality

Met for storage, partly met for blocks.

- Storage sits behind an adapter: `src/editor/core/store/index.ts` exports a memory store, a localStorage store
  and an IndexedDB sidecar, and the editor takes whichever the host passes.
- No vendor or product names in the code: the reference product is not named anywhere in the tree, and a guard
  test scans the working tree for it.
- **Not met** for the block model, which has one shape (props) and therefore one hardcoded assumption about what
  a block is. See 5.

## 8. Ease of integration

Met for documents, absent for people.

- Markdown, HTML, DOCX and a zip bundle round-trip, with `roundtrip.test.ts`, `markdown.test.ts`, `html.test.ts`,
  `docx.test.ts`.
- A documented surface: `docs/API.md`, `docs/ENGINE.md`, `docs/BEHAVIOUR.md`, plus per-plugin READMEs.
- **Not met:** there is no sharing, permissions or multi-user path, so integrating with another person's page is
  not possible at all.

## 9. Production readiness

Partly met.

- Error boundaries exist per block: `src/editor/core/block/BlockErrorBoundary.tsx` with `BlockProblem.tsx`.
- Tests run without a human: the suite is vitest, jsdom and puppeteer probes; the browser frames in this branch's
  reports were captured from a scripted probe.
- **Not met:** demo flows remain in the app shell. `app/App.tsx` wires `demoRegistry`, `demoPages` and
  `demoSettings`, and `createMockAiProvider()` is the only AI provider. The product does not distinguish demo
  content from real content.

## 10. Compliance

Partly met.

- Accessibility: a named standard is **not** stated anywhere. What is measured is contrast on one surface (the
  breadcrumb over a cover: 9.29:1 for the page name, 8.15:1 for "Pages", on white, black and a busy photo) and
  focus rings on the two elements that had the UA outline. No axe run, no screen-reader pass.
- No data leaves the browser: no fetch of user content, no analytics, no third-party calls except an embed's own
  iframe and the AI provider that does not exist yet.
- Licences of dependencies are **unchecked**.

## 11. Clean naming and docs

Partly met.

- Plain technical names in the code, and per-plugin READMEs that describe the real contract
  (`src/plugins/export/README.md`, `src/plugins/ai-review/README.md`, `src/blocks/table/REORDER.md`,
  `src/editor/core/store/README.md`).
- CONTRIBUTING.md carries the interaction rules that were learned the hard way: focus rings, reveal rules, tap
  targets, and the iframe limit.
- **Not met:** this file did not exist before today, and `docs/` has no index that says which doc is current for
  which subsystem.
