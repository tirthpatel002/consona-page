p = 'src/database/ui/timelineModel.test.ts'
s = open(p).read()
s = s.replace("""  monthTicks,
  todayScrollLeft,""", """  monthTicks,
  openingScrollLeft,
  todayScrollLeft,""", 1)
s = s.rstrip() + """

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
"""
open(p, 'w').write(s)
print('patched')
