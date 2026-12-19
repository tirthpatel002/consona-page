import { describe, expect, it } from 'vitest'
import type { StoredRow } from '../types'
import { chartData, donutSlices, MAX_GROUPS, MAX_SUB_GROUPS, niceMax } from './chartModel'

const row = (id: string, n?: number): StoredRow => ({
  id,
  databaseId: 'd',
  values: n === undefined ? {} : { pts: n },
  revision: 1,
  seq: 1,
  createdAt: 0,
  updatedAt: 0,
})
const pts = {
  id: 'pts',
  name: 'Pts',
  type: 'number' as const,
  config: { format: 'number' as const, showAs: 'number' as const, divideBy: 100 },
}

describe('chart data', () => {
  const a = [row('1', 2), row('2', 3)]
  const b = [row('3', 10)]
  it('counts rows per group', () => {
    const d = chartData(
      [
        { label: 'A', rows: a },
        { label: 'B', rows: b },
      ],
      [...a, ...b],
      { fn: 'count' },
    )
    expect(d.categories).toEqual(['A', 'B'])
    expect(d.series[0]?.values).toEqual([2, 1])
    expect(d.total).toBe(3)
  })
  it('sums a number property and builds a series per sub-group', () => {
    const d = chartData(
      [
        {
          label: 'A',
          rows: a,
          sub: [
            { label: 'x', rows: [a[0] as StoredRow] },
            { label: 'y', rows: [a[1] as StoredRow] },
          ],
        },
        { label: '', rows: b, sub: [{ label: 'x', rows: b }] },
      ],
      [...a, ...b],
      { property: pts, fn: 'sum' },
    )
    expect(d.categories).toEqual(['A', 'No value'])
    expect(d.series.map((s) => [s.label, s.values])).toEqual([
      ['x', [2, 10]],
      ['y', [3, 0]],
    ])
    expect(d.max).toBe(10)
    expect(d.total).toBe(15)
  })
  it('works without groups and caps groups and sub-groups', () => {
    expect(chartData(null, a, { fn: 'count' }).series[0]?.values).toEqual([2])
    const many = Array.from({ length: MAX_GROUPS + 5 }, (_, i) => ({ label: String(i), rows: [] }))
    const d = chartData(many, [], { fn: 'count' })
    expect(d.categories.length).toBe(MAX_GROUPS)
    expect(d.truncated).toBe(true)
    const subs = Array.from({ length: MAX_SUB_GROUPS + 3 }, (_, i) => ({ label: `s${String(i)}`, rows: [] }))
    expect(chartData([{ label: 'g', rows: [], sub: subs }], [], { fn: 'count' }).series.length).toBe(MAX_SUB_GROUPS)
  })
  it('slices a donut in proportion', () => {
    const s = donutSlices([1, 0, 3])
    expect(s.map((x) => x.index)).toEqual([0, 2])
    expect(s[1]?.end).toBeCloseTo(Math.PI * 2)
    expect(donutSlices([0, 0])).toEqual([])
  })
})

describe('the chart axis', () => {
  it('rounds the top up to a round number so ticks read cleanly', () => {
    expect(niceMax(456312)).toBe(500000)
    expect(niceMax(228000)).toBe(250000)
    expect(niceMax(9)).toBe(10)
    expect(niceMax(1)).toBe(1)
    expect(niceMax(0)).toBe(1)
  })
})
