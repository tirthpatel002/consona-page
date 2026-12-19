# Behaviour contract

The behaviours below are the ones a person notices first, so each one has a test and a fixed shape.
They are described in this package's own terms; nothing here refers to another product.

## Blocks

- **Checklist keys.** `Mod-Enter` ticks or unticks the checklist item under the caret, in one step, and
  does nothing in any other block. Enter on a ticked item starts a fresh, unticked one.
  (`src/plugins/lists/checklistKeys.ts`, `checklistKeys.test.ts`)
- **Markdown while typing.** `# ` to `### `, `- `, `1. `, `[ ] `, `> `, `---` and a code fence all turn the
  block into that type; Enter at the end of a heading starts a paragraph; Enter on an empty list item
  leaves the list. (`src/plugins/text`, `src/plugins/lists`)
- **Block menu.** Hovering a block shows a plus (insert below) and a handle: click the handle (or focus it
  and press Enter) for Turn into, Duplicate, Delete, Move and Copy link; dragging the handle moves the block.

## Databases: filters

- **Filter groups.** A view filter is a tree: a top level that matches All or Any, conditions, and nested
  And/Or groups up to three levels (`MAX_FILTER_DEPTH`). The panel edits the whole tree; saving writes it to
  the view. (`src/database/ui/panels.tsx` FilterEditor, `ux.test.tsx`)
- **Relative date filters.** `is today`, `is tomorrow`, `is yesterday`, `is one week ago`,
  `is one week from now`, `is one month ago`, `is one month from now`, `is in the past week`, `is this week`,
  `is next week`, the same three for months and years. Weeks run Sunday to Saturday; months and years are
  calendar spans, not rolling windows; a range matches when any part of it falls in the window.
  (`matchDate` in `src/database/query.ts`, `query.test.ts`)
- **"Today" is the reader's day.** `QueryContext.timeZone` (IANA name) decides which calendar day the
  relative filters and the calendar's today marker use; without it the day is UTC. The database view passes
  the browser's zone, so a reader in a +5:30 zone sees the right day after midnight local time.
  (`dayAnchor` in `src/database/query.ts`, calendar view)

## Chrome

- **Toolbar.** Below 48rem the toolbar keeps the first two groups and the insert button inline and puts the
  rest behind one "More tools" button, which opens a labelled panel with the remaining groups and the page
  panels. Above that width every control is inline. (`Toolbar.tsx`, `Toolbar.test.tsx`)
- **Narrow layout.** Below 48rem the page keeps a 16px margin, a simple table floors each column at 110px and
  scrolls sideways instead of squeezing the text, and a header label fills its column so it is not truncated.
