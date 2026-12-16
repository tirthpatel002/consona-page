p = 'src/database/ui/timelineModel.ts'
s = open(p).read()

s = s.replace('export const MIN_TICK_GAP_PX = 56', 'export const MIN_TICK_GAP_PX = 36', 1)

old = """/** How near today has to be to the projects before the axis stretches to include it. */
export const TODAY_REACH_DAYS = 45

/**
 * The days the axis covers: every bar with a margin. Today is folded in when it sits near the projects, so a
 * plan for next quarter does not open on six weeks of empty space; when it is far away the today marker pins to
 * the edge of the view instead. With no dated rows the axis is today plus a month.
 */"""
new = """/**
 * The days the axis covers: every bar with a margin, so the projects fill the view instead of a plan for next
 * quarter opening on weeks of empty space. Today is included only when the projects already reach it; when it
 * sits outside, the today marker pins to the edge of the view. With no dated rows the axis is today plus a month.
 */"""
assert old in s, 'doc'
s = s.replace(old, new, 1)

old = """  if (today >= from - TODAY_REACH_DAYS && today <= to + TODAY_REACH_DAYS) {
    from = Math.min(from, today - 7)
    to = Math.max(to, today + 7)
  }
  return { from, to }"""
new = """  return { from, to }"""
assert old in s, 'fold'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('model ok')

p = 'src/database/ui/timelineModel.test.ts'
s = open(p).read()
old = """  it('covers every bar and folds today in when it is near the projects', () => {
    const bars = barsOf([row('a', '2026-12-01', '2026-12-03')], 'when')
    const today = dayOf('2026-12-04')
    const { from, to } = axisRange(bars, today)
    expect(from).toBeLessThanOrEqual(dayOf('2026-12-01'))
    expect(from).toBeLessThanOrEqual(today - 7)
    expect(to).toBeGreaterThanOrEqual(dayOf('2026-12-03'))
  })"""
new = """  it('covers every bar with a margin on both sides', () => {
    const bars = barsOf([row('a', '2026-12-01', '2026-12-03')], 'when')
    const { from, to } = axisRange(bars, dayOf('2026-12-04'))
    expect(from).toBe(dayOf('2026-11-28'))
    expect(to).toBe(dayOf('2026-12-10'))
  })"""
assert old in s, 'test1'
s = s.replace(old, new, 1)

old = """    const { from } = axisRange(bars, today)
    expect(from).toBe(dayOf('2027-01-15'))
    expect(from).toBeGreaterThan(today)"""
new = """    const { from } = axisRange(bars, today)
    expect(from).toBe(dayOf('2027-01-15'))
    expect(from).toBeGreaterThan(today + 14)"""
assert old in s, 'test2'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('tests ok')
