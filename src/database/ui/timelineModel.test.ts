import type { StoredRow } from '../types'
import { describe, expect, it } from 'vitest'
import {
  MIN_TICK_GAP_PX,
  PX_PER_DAY,
  ZOOMS,
  axisRange,
  axisTicks,
  todayInWindow,
  barColour,
  barsOf,
  fitPx,
  dayOf,
  dependencyLinks,
  dragBar,
  isoOfDay,
  labelWidth,
  monthBands,
  monthTicks,
  planLabels,
  openingScrollLeft,
  todayScrollLeft,
  withBounds,
  zoomOf,
} from './timelineModel'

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
  it('covers every bar with a margin on both sides', () => {
    const bars = barsOf([row('a', '2026-12-01', '2026-12-03')], 'when')
    const { from, to } = axisRange(bars, dayOf('2026-12-04'))
    expect(from).toBe(dayOf('2026-11-28'))
    expect(to).toBe(dayOf('2026-12-10'))
  })
  it('does not open a next-quarter plan on weeks of empty space before it', () => {
    const bars = barsOf([row('a', '2027-01-18', '2027-01-29')], 'when')
    const today = dayOf('2026-12-16')
    const { from } = axisRange(bars, today)
    expect(from).toBe(dayOf('2027-01-15'))
    expect(from).toBeGreaterThan(today + 14)
  })
  it('falls back to a month around today when nothing is dated', () => {
    const today = dayOf('2026-12-16')
    expect(axisRange([], today)).toEqual({ from: today - 7, to: today + 30 })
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

describe('timeline zoom and axis labels', () => {
  it('offers a fit level and five fixed ones, each wider than the last', () => {
    expect(ZOOMS.map((z) => z.label)).toEqual(['Fit to dates', 'Days', 'Weeks', 'Months', 'Quarters', 'Years'])
    const spans = ZOOMS.filter((z) => z.id !== 'fit').map((z) => PX_PER_DAY[z.id])
    expect(spans).toEqual([...spans].sort((a, b) => b - a))
  })
  it('fits the whole date range into the visible width', () => {
    const from = dayOf('2027-01-08')
    const to = dayOf('2027-04-19')
    const px = fitPx(from, to, 700)
    expect(px * (to - from + 1)).toBeLessThanOrEqual(700)
    expect(px).toBeGreaterThan(0.35)
    // A very narrow viewport still gets the 240px floor rather than an unreadable scale.
    expect(fitPx(from, to, 100)).toBe(fitPx(from, to, 240))
    expect(fitPx(from, dayOf('2027-01-09'), 900)).toBe(40)
  })
  it('reads a stored zoom and falls back to weeks for anything it does not know', () => {
    expect(zoomOf('quarter')).toBe('quarter')
    expect(zoomOf('year')).toBe('year')
    expect(zoomOf('fortnight')).toBe('week')
    expect(zoomOf(undefined)).toBe('week')
  })
  it('drops axis labels that would sit closer together than the minimum gap', () => {
    const from = dayOf('2027-01-01')
    const to = dayOf('2027-12-31')
    const wide = monthTicks(from, to, PX_PER_DAY.month)
    const narrow = monthTicks(from, to, PX_PER_DAY.year)
    expect(wide.length).toBe(12)
    expect(narrow.length).toBeLessThan(wide.length)
    for (const ticks of [wide, narrow]) {
      const px = ticks === wide ? PX_PER_DAY.month : PX_PER_DAY.year
      const lefts = ticks.map((t) => t.at * px)
      for (let i = 1; i < lefts.length; i++) expect(lefts[i] - lefts[i - 1]).toBeGreaterThanOrEqual(MIN_TICK_GAP_PX)
    }
    expect(narrow[0]?.label).toContain('2027')
  })
  it('keeps the first label when the axis starts mid-month', () => {
    const ticks = monthTicks(dayOf('2027-03-18'), dayOf('2027-06-30'), PX_PER_DAY.week)
    expect(ticks[0]).toEqual({ label: 'Mar 2027', at: 0 })
  })
  it('scrolls today a third in from the left edge and never behind the start', () => {
    const from = dayOf('2027-01-01')
    const today = dayOf('2027-02-10')
    const px = PX_PER_DAY.week
    expect(todayScrollLeft(from, today, px, 900)).toBe((today - from) * px - 300)
    expect(todayScrollLeft(from, today, px, 100_000)).toBe(0)
    expect(todayScrollLeft(from, from, px, 390)).toBe(0)
  })
})

describe('timeline opening position', () => {
  it('opens on the first project instead of the empty weeks before it', () => {
    const from = dayOf('2026-12-09')
    const bars = [
      { id: 'a', start: dayOf('2027-01-18'), end: dayOf('2027-01-29') },
      { id: 'b', start: dayOf('2027-02-08'), end: dayOf('2027-02-08') },
    ]
    const today = dayOf('2026-12-16')
    const left = openingScrollLeft(from, bars, today, PX_PER_DAY.week)
    const firstBarLeft = (bars[0].start - from) * PX_PER_DAY.week
    expect(left).toBe(firstBarLeft - 8)
    expect(left).toBeGreaterThan(0)
  })
  it('opens on today when nothing is dated, and never behind the start', () => {
    const from = dayOf('2026-12-09')
    const today = dayOf('2026-12-16')
    expect(openingScrollLeft(from, [], today, PX_PER_DAY.week)).toBe(7 * PX_PER_DAY.week - 8)
    expect(openingScrollLeft(today, [], today, PX_PER_DAY.week)).toBe(0)
  })
})

describe('timeline scale and colours', () => {
  it('bands the axis by month and ticks it by the zoom step', () => {
    const from = dayOf('2027-01-04')
    const to = dayOf('2027-03-31')
    expect(monthBands(from, to).map((b) => b.label)).toEqual(['Jan 2027', 'Feb 2027', 'Mar 2027'])
    const week = axisTicks(from, to, PX_PER_DAY.week, 'week')
    expect(week.length).toBeGreaterThan(8)
    expect(week.every((t) => t.label.length <= 2)).toBe(true)
    // The month row above the ticks already names each month, so the ticks carry no text of their own.
    const month = axisTicks(from, to, PX_PER_DAY.month, 'month')
    expect(month.map((t) => t.label)).toEqual(['', '', ''])
    expect(month.every((t) => t.major)).toBe(true)
    const fit = axisTicks(from, to, PX_PER_DAY.fit, 'fit')
    expect(fit.every((t) => t.label === '')).toBe(true)
    const quarter = axisTicks(from, to, PX_PER_DAY.quarter, 'quarter')
    expect(quarter.map((t) => t.label)).toEqual(['Q1'])
  })
  it('gives day zoom one tick per day and drops none of them', () => {
    const from = dayOf('2027-02-01')
    const to = dayOf('2027-02-10')
    const ticks = axisTicks(from, to, PX_PER_DAY.day, 'day')
    expect(ticks.map((t) => t.label)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'])
    expect(ticks[0]?.major).toBe(true)
    expect(ticks[1]?.major).toBe(false)
  })
  it('takes a bar colour from the option picked in a select or status property', () => {
    const schema = {
      properties: [
        {
          id: 'status',
          type: 'status',
          config: {
            options: [
              { id: 's_doing', color: 'blue' },
              { id: 's_blocked', color: 'red' },
            ],
          },
        },
        { id: 'title', type: 'title' },
      ],
    }
    expect(barColour(schema, 'status', { status: 's_blocked' })).toBe('red')
    expect(barColour(schema, 'status', {})).toBeNull()
    expect(barColour(schema, 'title', { title: 'x' })).toBeNull()
    expect(barColour(schema, '', { status: 's_doing' })).toBeNull()
  })
})

describe('timeline label placement', () => {
  const names: Record<string, string> = {
    a: 'Warehouse cutover',
    b: 'Reconciliation job',
    c: 'Billing migration',
    d: 'Search rebuild: indexing',
  }
  const nameOf = (id: string) => names[id] ?? 'Untitled'
  const from = dayOf('2027-01-01')

  it('keeps a name inside a bar that is wide enough for it', () => {
    const bars = [{ id: 'a', start: from + 10, end: from + 40 }]
    const plan = planLabels(bars, nameOf, from, 16, 1200, false)
    expect(plan.get('a')?.where).toBe('inside')
  })

  it('puts a name beside a short bar, and drops it when it would overlap the previous one', () => {
    // Two single-date rows one day apart: the first name takes the space, the second cannot have it.
    const bars = [
      { id: 'a', start: from + 10, end: from + 10 },
      { id: 'b', start: from + 11, end: from + 11 },
    ]
    const plan = planLabels(bars, nameOf, from, 16, 1200, false)
    expect(plan.get('a')?.where).toBe('right')
    expect(plan.get('b')?.where).not.toBe('right')
  })

  it('never places a name past the right edge of the grid', () => {
    const bars = [{ id: 'c', start: from + 60, end: from + 61 }]
    const gridWidth = 62 * 16
    const plan = planLabels(bars, nameOf, from, 16, gridWidth, false)
    const placement = plan.get('c')
    expect(placement?.where === 'left' || placement?.where === 'none').toBe(true)
    if (placement?.where === 'left') expect(placement.left + labelWidth(nameOf('c'))).toBeLessThanOrEqual(gridWidth)
  })

  it('draws no names beside bars on a phone, where the row column carries them', () => {
    const bars = [
      { id: 'a', start: from + 10, end: from + 10 },
      { id: 'd', start: from + 40, end: from + 41 },
    ]
    const plan = planLabels(bars, nameOf, from, 3, 380, true)
    expect([...plan.values()].every((p) => p.where === 'none' || p.where === 'inside')).toBe(true)
  })
})

describe('today inside the visible window', () => {
  it('is inside when the marker sits within the scrolled slice', () => {
    expect(todayInWindow(120, 0, 400)).toBe(true)
    expect(todayInWindow(120, 100, 400)).toBe(true)
  })

  it('is outside before the slice starts and after it ends', () => {
    expect(todayInWindow(-40, 0, 400)).toBe(false)
    expect(todayInWindow(900, 0, 400)).toBe(false)
  })

  it('counts as inside before the width is known, as long as it is not behind the slice', () => {
    expect(todayInWindow(10, 0, 0)).toBe(true)
    expect(todayInWindow(-10, 0, 0)).toBe(false)
  })
})
