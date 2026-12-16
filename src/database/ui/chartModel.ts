import { calculate } from '../query'
import type { Calculation, Property, StoredRow } from '../types'

export const CHART_TYPES = ['bar', 'hbar', 'line', 'donut', 'number'] as const
export type ChartType = (typeof CHART_TYPES)[number]

export const MAX_GROUPS = 200
export const MAX_SUB_GROUPS = 50

export interface Series {
  readonly label: string
  readonly values: readonly number[]
}
export interface ChartData {
  /** One entry per group on the main axis. */
  readonly categories: readonly string[]
  /** One series per sub-group (one series named "All" when there is no sub-group). */
  readonly series: readonly Series[]
  /** Largest stacked or single value, for scaling. At least 1. */
  readonly max: number
  /** Value of the whole data set (for the number chart). */
  readonly total: number
  readonly truncated: boolean
}

type G = { readonly label: string; readonly rows: readonly StoredRow[]; readonly sub?: readonly G[] }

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
 * `median`) of a number property. Groups beyond 200 and sub-groups beyond 50 are dropped and `truncated` is set.
 */
export function chartData(
  groups: readonly G[] | null,
  allRows: readonly StoredRow[],
  value: { readonly property?: Property; readonly fn: Calculation },
): ChartData {
  const measure = (rows: readonly StoredRow[]): number => {
    if (!value.property || value.fn === 'count' || value.fn === 'none') return rows.length
    const r = calculate(value.property, rows, value.fn)
    return typeof r === 'number' && Number.isFinite(r) ? r : 0
  }
  const source: readonly G[] = groups ?? [{ label: 'All', rows: allRows }]
  const used = source.slice(0, MAX_GROUPS)
  let truncated = used.length < source.length
  const subLabels: string[] = []
  for (const g of used) for (const s of g.sub ?? []) if (!subLabels.includes(s.label)) subLabels.push(s.label)
  if (subLabels.length > MAX_SUB_GROUPS) {
    subLabels.length = MAX_SUB_GROUPS
    truncated = true
  }
  const hasSub = subLabels.length > 0
  const names = hasSub ? subLabels : ['All']
  const series: Series[] = names.map((label) => ({
    label,
    values: used.map((g) => {
      if (!hasSub) return measure(g.rows)
      const s = g.sub?.find((x) => x.label === label)
      return s ? measure(s.rows) : 0
    }),
  }))
  const stacked = used.map((_, i) => series.reduce((sum, s) => sum + Math.max(0, s.values[i] ?? 0), 0))
  return {
    categories: used.map((g) => g.label || 'No value'),
    series,
    max: niceMax(Math.max(1, ...stacked)),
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
