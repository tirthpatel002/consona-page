import type { StoredRow } from '../types'

export interface Nesting {
  /** Rows in display order: each parent followed by its visible sub-items. */
  readonly rows: readonly StoredRow[]
  readonly depth: ReadonlyMap<string, number>
  /** Rows that have sub-items among the given rows. */
  readonly parents: ReadonlySet<string>
}

/**
 * Arranges rows under their parents. `parentOf` gives a row's parent id (from a one-page relation). A row whose
 * parent is not among `rows` (filtered out, deleted) is shown at the top level. Cycles cannot hang the walk:
 * a row is placed once. Sub-items of collapsed parents are left out.
 */
export function nestRows(
  rows: readonly StoredRow[],
  parentOf: (row: StoredRow) => string | undefined,
  expanded: ReadonlySet<string>,
): Nesting {
  const ids = new Set(rows.map((r) => r.id))
  const kids = new Map<string, StoredRow[]>()
  const top: StoredRow[] = []
  for (const r of rows) {
    const p = parentOf(r)
    if (p && p !== r.id && ids.has(p)) kids.set(p, [...(kids.get(p) ?? []), r])
    else top.push(r)
  }
  const out: StoredRow[] = []
  const depth = new Map<string, number>()
  const placed = new Set<string>()
  const walk = (r: StoredRow, d: number) => {
    if (placed.has(r.id)) return
    placed.add(r.id)
    depth.set(r.id, d)
    out.push(r)
    if (expanded.has(r.id)) for (const c of kids.get(r.id) ?? []) walk(c, d + 1)
  }
  for (const r of top) walk(r, 0)
  // Rows only reachable through a cycle are shown at the top level so none disappear.
  const reach = new Set<string>()
  const mark = (r: StoredRow) => {
    if (reach.has(r.id)) return
    reach.add(r.id)
    for (const c of kids.get(r.id) ?? []) mark(c)
  }
  for (const r of top) mark(r)
  for (const r of rows) if (!reach.has(r.id)) walk(r, 0)
  return { rows: out, depth, parents: new Set(kids.keys()) }
}

/** Share of sub-items done, for a progress display: `done` counts rows for which `isDone` is true. */
export function progressOfChildren(
  rows: readonly StoredRow[],
  parentOf: (row: StoredRow) => string | undefined,
  isDone: (row: StoredRow) => boolean,
): ReadonlyMap<string, number> {
  const total = new Map<string, number>()
  const done = new Map<string, number>()
  for (const r of rows) {
    const p = parentOf(r)
    if (!p) continue
    total.set(p, (total.get(p) ?? 0) + 1)
    if (isDone(r)) done.set(p, (done.get(p) ?? 0) + 1)
  }
  return new Map([...total].map(([p, n]) => [p, (done.get(p) ?? 0) / n]))
}
