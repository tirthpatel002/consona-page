import type { StoredRow } from '../types'
import { describe, expect, it } from 'vitest'
import { dependencyLinks, axisRange, barsOf, dayOf, dragBar, isoOfDay, monthTicks, withBounds } from './timelineModel'

const row = (id: string, start?: string, end?: string): StoredRow => ({
  id,
  databaseId: 'd',
  values: start ? { when: end ? { start, end } : { start } } : {},
  revision: 1,
  seq: 1,
  createdAt: 0,
  updatedAt: 0,
})

describe('timeline model', () => {
  it('turns dates into inclusive day bars and skips undated rows', () => {
    const bars = barsOf([row('a', '2026-12-01', '2026-12-03'), row('b', '2026-12-05'), row('c')], 'when')
    expect(bars.map((b) => [b.id, b.end - b.start])).toEqual([
      ['a', 2],
      ['b', 0],
    ])
  })
  it('covers every bar and today', () => {
    const bars = barsOf([row('a', '2026-12-01', '2026-12-03')], 'when')
    const today = dayOf('2026-12-04')
    const { from, to } = axisRange(bars, today)
    expect(from).toBeLessThanOrEqual(dayOf('2026-12-01'))
    expect(to).toBeGreaterThanOrEqual(today + 30)
  })
  it('moves and resizes without inverting a bar', () => {
    const bar = { id: 'a', start: 10, end: 12 }
    expect(dragBar(bar, 'move', 3)).toEqual({ start: 13, end: 15 })
    expect(dragBar(bar, 'start', 5)).toEqual({ start: 12, end: 12 })
    expect(dragBar(bar, 'end', -9)).toEqual({ start: 10, end: 10 })
  })
  it('writes bounds back, keeping a single day as one date and the time of day', () => {
    expect(
      withBounds({ start: '2026-12-01T09:00', end: '2026-12-03' }, dayOf('2026-12-02'), dayOf('2026-12-04')),
    ).toEqual({
      start: '2026-12-02T09:00',
      end: '2026-12-04',
    })
    expect(withBounds({ start: '2026-12-01', end: '2026-12-03' }, dayOf('2026-12-02'), dayOf('2026-12-02'))).toEqual({
      start: '2026-12-02',
    })
    expect(isoOfDay(dayOf('2026-02-28') + 1)).toBe('2026-03-01')
    expect(monthTicks(dayOf('2026-11-28'), dayOf('2026-12-03')).map((t) => t.at)).toEqual([0, 3])
  })

  it('links blockers to blocked items and flags overlaps', () => {
    const bars = [
      { id: 'a', start: 1, end: 3 },
      { id: 'b', start: 5, end: 6 },
      { id: 'c', start: 2, end: 4 },
    ]
    const deps: Record<string, string[]> = { b: ['a', 'zz'], c: ['a'], a: ['a'] }
    const links = dependencyLinks(bars, (id) => deps[id])
    expect(links.map((l) => [l.from, l.to, l.conflict])).toEqual([
      ['a', 'b', false],
      ['a', 'c', true],
    ])
  })
})
