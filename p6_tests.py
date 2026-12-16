p = 'src/database/ui/timelineModel.ts'
s = open(p).read()

old = """/** The days the axis covers: all bars plus today, with a margin, and at least a month. */
export function axisRange(bars: readonly Bar[], today: number): { from: number; to: number } {
  let from = today - 7
  let to = today + 30
  for (const b of bars) {
    from = Math.min(from, b.start - 3)
    to = Math.max(to, b.end + 7)
  }
  return { from, to }
}"""
new = """/** How near today has to be to the projects before the axis stretches to include it. */
export const TODAY_REACH_DAYS = 45

/**
 * The days the axis covers: every bar with a margin. Today is folded in when it sits near the projects, so a
 * plan for next quarter does not open on six weeks of empty space; when it is far away the today marker pins to
 * the edge of the view instead. With no dated rows the axis is today plus a month.
 */
export function axisRange(bars: readonly Bar[], today: number): { from: number; to: number } {
  if (bars.length === 0) return { from: today - 7, to: today + 30 }
  let from = Infinity
  let to = -Infinity
  for (const b of bars) {
    from = Math.min(from, b.start - 3)
    to = Math.max(to, b.end + 7)
  }
  if (today >= from - TODAY_REACH_DAYS && today <= to + TODAY_REACH_DAYS) {
    from = Math.min(from, today - 7)
    to = Math.max(to, today + 7)
  }
  return { from, to }
}"""
assert old in s, 'axisRange'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('range ok')

# Tests: the axis now follows the projects, plus coverage for ticks, bands and bar colours.
p = 'src/database/ui/timelineModel.test.ts'
s = open(p).read()
old = """  it('covers every bar and today', () => {
    const bars = barsOf([row('a', '2026-12-01', '2026-12-03')], 'when')
    const today = dayOf('2026-12-04')
    const { from, to } = axisRange(bars, today)
    expect(from).toBeLessThanOrEqual(dayOf('2026-12-01'))
    expect(to).toBeGreaterThanOrEqual(today + 30)
  })"""
new = """  it('covers every bar and folds today in when it is near the projects', () => {
    const bars = barsOf([row('a', '2026-12-01', '2026-12-03')], 'when')
    const today = dayOf('2026-12-04')
    const { from, to } = axisRange(bars, today)
    expect(from).toBeLessThanOrEqual(dayOf('2026-12-01'))
    expect(from).toBeLessThanOrEqual(today - 7)
    expect(to).toBeGreaterThanOrEqual(dayOf('2026-12-03'))
  })
  it('does not open a next-quarter plan on weeks of empty space before it', () => {
    const bars = barsOf([row('a', '2027-01-18', '2027-01-29')], 'when')
    const today = dayOf('2026-12-16')
    const { from } = axisRange(bars, today)
    expect(from).toBe(dayOf('2027-01-15'))
    expect(from).toBeGreaterThan(today)
  })
  it('falls back to a month around today when nothing is dated', () => {
    const today = dayOf('2026-12-16')
    expect(axisRange([], today)).toEqual({ from: today - 7, to: today + 30 })
  })"""
assert old in s, 'range test'
s = s.replace(old, new, 1)

s = s.rstrip() + """

describe('timeline scale and colours', () => {
  it('bands the axis by month and ticks it by the zoom step', () => {
    const from = dayOf('2027-01-04')
    const to = dayOf('2027-03-31')
    expect(monthBands(from, to).map((b) => b.label)).toEqual(['Jan 2027', 'Feb 2027', 'Mar 2027'])
    const week = axisTicks(from, to, PX_PER_DAY.week, 'week')
    expect(week.length).toBeGreaterThan(8)
    expect(week.every((t) => t.label.length <= 2)).toBe(true)
    const month = axisTicks(from, to, PX_PER_DAY.month, 'month')
    expect(month.map((t) => t.label)).toEqual(['Jan', 'Feb', 'Mar'])
    expect(month.every((t) => t.major)).toBe(true)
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
          config: { options: [{ id: 's_doing', color: 'blue' }, { id: 's_blocked', color: 'red' }] },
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
"""
s = s.replace("""  axisRange,
  barsOf,""", """  axisRange,
  axisTicks,
  barColour,
  barsOf,""", 1)
s = s.replace("""  monthTicks,
  openingScrollLeft,""", """  monthBands,
  monthTicks,
  openingScrollLeft,""", 1)
open(p, 'w').write(s)
print('tests ok')
