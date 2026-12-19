import { calculate } from '../query'
import type { Calculation, Property, StoredRow } from '../types'

export const CHART_TYPES = ['bar', 'hbar', 'line', 'area', 'donut', 'number'] as const
export type ChartType = (typeof CHART_TYPES)[number]

export type ChartSort = 'none' | 'label' | 'value_desc' | 'value_asc'

export const MAX_GROUPS = 200
export const MAX_SUB_GROUPS = 50

export interface Series {
  readonly key: string
  readonly label: string
  readonly values: readonly number[]
}
export interface ChartData {
  /** Group keys matching `categories`, for option color lookup and click-to-filter drill-down. */
  readonly categoryKeys: readonly string[]
  /** One entry per group on the main axis. */
  readonly categories: readonly string[]
  /** One series per sub-group (one series named "All" when there is no sub-group). */
  readonly series: readonly Series[]
  /** Axis upper bound: stacked sum max when stacked, or single-bar max when grouped/line/area. At least 1. */
  readonly max: number
  /** Value of the whole data set (for the number chart). */
  readonly total: number
  readonly truncated: boolean
}

type G = {
  readonly key?: string
  readonly label: string
  readonly rows: readonly StoredRow[]
  readonly sub?: readonly G[]
}

/** Rounds an axis top up to a round number, so the ticks read 500,000 rather than 456,312. */
export function niceMax(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const scaled = value / magnitude
  const step = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10
  return step * magnitude
}

/**
 * Turns groups into chart data. The value is a count of rows, or a calculation (`sum`, `average`, `min`, `max`,
 * `median`) of a number property. Supports stacked vs grouped max calculation and X-axis sorting.
 */
export function chartData(
  groups: readonly G[] | null,
  allRows: readonly StoredRow[],
  value: { readonly property?: Property; readonly fn: Calculation },
  options: { readonly stacked?: boolean; readonly sortBy?: ChartSort } = {},
): ChartData {
  const measure = (rows: readonly StoredRow[]): number => {
    if (!value.property || value.fn === 'count' || value.fn === 'none') return rows.length
    const r = calculate(value.property, rows, value.fn)
    return typeof r === 'number' && Number.isFinite(r) ? r : 0
  }
  const source: readonly G[] = groups ?? [{ key: '', label: 'All', rows: allRows }]
  const used = source.slice(0, MAX_GROUPS)
  let truncated = used.length < source.length
  const subEntries: { key: string; label: string }[] = []
  for (const g of used) {
    for (const s of g.sub ?? []) {
      const k = s.key ?? s.label
      if (!subEntries.some((e) => e.label === s.label)) subEntries.push({ key: k, label: s.label })
    }
  }
  if (subEntries.length > MAX_SUB_GROUPS) {
    subEntries.length = MAX_SUB_GROUPS
    truncated = true
  }
  const hasSub = subEntries.length > 0
  const seriesMeta = hasSub ? subEntries : [{ key: 'all', label: 'All' }]

  const rowsData = used.map((g) => {
    const label = g.label || 'No value'
    const key = g.key ?? label
    const vals = seriesMeta.map((meta) => {
      if (!hasSub) return measure(g.rows)
      const s = g.sub?.find((x) => x.label === meta.label)
      return s ? measure(s.rows) : 0
    })
    const sum = vals.reduce((a, b) => a + Math.max(0, b), 0)
    return { key, label, vals, sum }
  })

  if (options.sortBy === 'label') {
    rowsData.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }))
  } else if (options.sortBy === 'value_desc') {
    rowsData.sort((a, b) => b.sum - a.sum)
  } else if (options.sortBy === 'value_asc') {
    rowsData.sort((a, b) => a.sum - b.sum)
  }

  const series: Series[] = seriesMeta.map((meta, si) => ({
    key: meta.key,
    label: meta.label,
    values: rowsData.map((r) => r.vals[si] ?? 0),
  }))

  const stackedSums = rowsData.map((r) => r.sum)
  const singleVals = series.flatMap((s) => s.values.map((v) => Math.max(0, v)))
  const rawMax = options.stacked ? Math.max(1, ...stackedSums) : Math.max(1, ...singleVals)

  return {
    categoryKeys: rowsData.map((r) => r.key),
    categories: rowsData.map((r) => r.label),
    series,
    max: niceMax(rawMax),
    total: measure(allRows),
    truncated,
  }
}

/** Donut slices as start and end angles (radians from the top). Negative and zero values get no slice. */
export function donutSlices(values: readonly number[]): { start: number; end: number; index: number }[] {
  const positive = values.map((v) => Math.max(0, v))
  const sum = positive.reduce((a, b) => a + b, 0)
  if (sum === 0) return []
  let at = 0
  const out: { start: number; end: number; index: number }[] = []
  positive.forEach((v, index) => {
    if (v === 0) return
    const end = at + (v / sum) * Math.PI * 2
    out.push({ start: at, end, index })
    at = end
  })
  return out
}
