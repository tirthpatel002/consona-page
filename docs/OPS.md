# Agent ops (`page/ops`)

Agents do not write ProseMirror JSON. They read derived views and apply short steps. The page validates with the same block Zod schemas the editor uses.

## Flow

1. `caps(registry.blocks)` — live catalog (types, writable flag, props JSON Schema from Zod, templates)
2. `outline` / `readCompact` / `block` — what is on this page
3. Model emits short steps (host may inject `rev` / `rid`)
4. `toEngine(edit, { rev, rid })` → `pages.edit` / `engine.edit`

Markdown is a **transport for text** (headings, paragraphs, lists, …). The document stores real nodes. Embeds use `set` / `embed` + props, not Markdown.

## Short steps

| Step                                   | Meaning                          |
| -------------------------------------- | -------------------------------- |
| `{ md, to }`                           | Replace text block from Markdown |
| `{ add, text }`                        | Insert Markdown after id         |
| `{ set, …fields }` or `{ set, props }` | Patch embed props (id in `set`)  |
| `{ embed, type, props? }`              | Insert writable embed after id   |
| `{ del }`                              | Delete                           |
| `{ move, after }`                      | Move                             |

Example:

```ts
import { caps, toEngine, editSchema } from 'page/ops'

const catalog = caps(registry.blocks)
const mapped = toEngine(
  [
    { md: 'b2', to: 'Turn this on for **docs** on Monday.' },
    { set: 'b3', variant: 'warning' },
  ],
  { rev: outline.revision, rid: crypto.randomUUID() },
)
if (mapped.ok) await pages.edit(pageId, mapped.request)
```

`editSchema(writableTypes)` is JSON Schema for one LLM tool. Fill `writableTypes` from `catalog.blocks.filter(b => b.write).map(b => b.type)`.

## Protocol only

This doc does not list every block’s fields. Call `caps()` — that is the single source of truth with the editor.

## Mistakes

Invalid steps are refused atomically (schema, ids, locks, stale `rev`). Valid-but-wrong content is a model judgment issue: use ask/review, `undo`, and history. See also [ENGINE.md](./ENGINE.md).
