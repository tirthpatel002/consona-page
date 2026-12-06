# Feature checklist

One row per target capability. Status: **Has** (in the package, covered by tests), **Partial**, **Check** (confirmed by a test or note in phase 0), **Gap** with the build phase that closes it, **Excluded** (out of scope by decision).
Updated as each phase lands.

## Pages and the block editor

| Capability                                                                                    | Status  |
| --------------------------------------------------------------------------------------------- | ------- |
| Block editor with slash menu, drag gutter, turn into, duplicate, move, delete                 | Has     |
| Basic blocks: text, headings 1 to 3, to-do, bullets, numbers, toggle, quote, divider, callout | Check   |
| Markdown shortcuts while typing                                                               | Has     |
| Text color, highlight, block color                                                            | Check   |
| Columns, tabs block, breadcrumb, callout                                                      | Has     |
| Table of contents block                                                                       | Phase 7 |
| Math equation, code, Mermaid diagram                                                          | Has     |
| Media: image, video, audio, file, PDF, bookmark, embeds                                       | Partial |
| Simple (non-database) table                                                                   | Has     |
| Sub-pages, page preview, breadcrumbs                                                          | Has     |
| Synced blocks                                                                                 | Phase 7 |
| Mentions: page, date, reminder; links and backlinks                                           | Phase 7 |
| Comments: page, inline, block, threads, resolve                                               | Has     |
| Page version history with restore                                                             | Phase 7 |
| Trash, restore, archive, duplicate, move                                                      | Partial |
| Page look: icon, cover, font choice, small text, full width                                   | Check   |
| Import and export                                                                             | Partial |
| Offline use                                                                                   | Has     |
| Presentation mode, wiki, page verification                                                    | Later   |

## Databases, properties and rows

| Capability                                             | Status   |
| ------------------------------------------------------ | -------- |
| Database made of pages (rows are pages)                | Has      |
| Inline and full-page databases                         | Phase 3  |
| Property: title (name)                                 | Has      |
| Properties: text, number, select, multi-select, status | Has      |
| Property: date                                         | Has      |
| Properties: checkbox, URL, email, phone                | Has      |
| Property: files and media                              | Has      |
| Properties: created time, last edited time, unique ID  | Has      |
| Property: place                                        | Has      |
| Properties: person, created by, last edited by         | Excluded |
| Property: verification and owner                       | Excluded |
| Property limit and edit rules                          | Has      |
| Data sources behind a database                         | Has      |

## Views and how they behave

| Capability                                                                                                                 | Status  |
| -------------------------------------------------------------------------------------------------------------------------- | ------- |
| Multiple views per database, tabs, reorder, rename, duplicate, delete                                                      | Done    |
| Table view                                                                                                                 | Done    |
| List view                                                                                                                  | Done    |
| Board view                                                                                                                 | Has     |
| Gallery view                                                                                                               | Has     |
| Calendar view                                                                                                              | Has     |
| Timeline view                                                                                                              | Has     |
| Chart view                                                                                                                 | Done    |
| Map view                                                                                                                   | Has     |
| Form view                                                                                                                  | Has     |
| Dashboard view (Mar 2026)                                                                                                  | Has     |
| Linked database views, views over other data sources, mixed tabs                                                           | Partial |
| How pages open: side peek, center peek, full page                                                                          | Phase 3 |
| Conditional color                                                                                                          | Done    |
| Database search and lock database                                                                                          | Done    |
| Type-to-create colored tags, header menus, add-property "+", hover add on timeline, chart tooltips, optional tile map slot | Done    |

## Filter, sort, group, calculate

| Capability                              | Status |
| --------------------------------------- | ------ |
| Filters per property type               | Done   |
| Advanced filters with AND and OR groups | Done   |
| Sorts and groups                        | Done   |
| Calculations                            | Done   |
| Sub-items and dependencies              | Has    |
| Task database and sprints               | Later  |

## Relations, rollups and formulas

| Capability                                                | Status |
| --------------------------------------------------------- | ------ |
| Relations: one-way, two-way, to itself, limit to one page | Has    |
| Rollups                                                   | Has    |
| Formulas 2.0                                              | Has    |

## Templates, buttons, automations

| Capability                                                                                             | Status   |
| ------------------------------------------------------------------------------------------------------ | -------- |
| Database templates, default template, repeating templates                                              | Phase 7  |
| Template button block                                                                                  | Phase 7  |
| Button property and database automations: local actions                                                | Phase 7  |
| Automations that call outside services                                                                 | Excluded |
| Custom page layout for a database                                                                      | Phase 7  |
| AI Autofill, agents, meeting notes                                                                     | Excluded |
| Column permissions, permission on who can create pages, synced databases from GitHub, Jira, Salesforce | Excluded |

## Phase 7 additions

Template button block, table of contents block, synced block, backlinks section, version restore, trash and restore, duplicate page (with subpages), CSV export. See docs/DATABASE.md for limits.
