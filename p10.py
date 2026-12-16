p = 'src/database/ui/timelineModel.test.ts'
s = open(p).read()
old = """  it('offers five zoom levels, each with a wider span than the last', () => {
    expect(ZOOMS.map((z) => z.label)).toEqual(['Days', 'Weeks', 'Months', 'Quarters', 'Years'])
    const spans = ZOOMS.map((z) => PX_PER_DAY[z.id])
    expect(spans).toEqual([...spans].sort((a, b) => b - a))
  })"""
new = """  it('offers a fit level and five fixed ones, each wider than the last', () => {
    expect(ZOOMS.map((z) => z.label)).toEqual([
      'Fit to dates',
      'Days',
      'Weeks',
      'Months',
      'Quarters',
      'Years',
    ])
    const spans = ZOOMS.filter((z) => z.id !== 'fit').map((z) => PX_PER_DAY[z.id])
    expect(spans).toEqual([...spans].sort((a, b) => b - a))
  })
  it('fits the whole date range into the visible width', () => {
    const from = dayOf('2027-01-08')
    const to = dayOf('2027-04-19')
    const px = fitPx(from, to, 700)
    expect(px * (to - from + 1)).toBeLessThanOrEqual(700)
    expect(px).toBeGreaterThan(0.35)
    expect(fitPx(from, to, 100)).toBe(0.35)
    expect(fitPx(from, dayOf('2027-01-09'), 900)).toBe(40)
  })"""
assert old in s, 'zoom test'
s = s.replace(old, new, 1)
s = s.replace("""  barsOf,""", """  barsOf,
  fitPx,""", 1)
open(p, 'w').write(s)

p = 'src/database/ui/timelineControls.test.tsx'
s = open(p).read()
old = """      ['Days', 'Weeks', 'Months', 'Quarters', 'Years'],"""
new = """      ['Fittodates', 'Days', 'Weeks', 'Months', 'Quarters', 'Years'],"""
assert old in s, 'controls'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('ok')
