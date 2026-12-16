p = 'src/database/ui/timelineModel.test.ts'
s = open(p).read()
s = s.replace("""  monthBands,
  monthTicks,""", """  labelWidth,
  monthBands,
  monthTicks,
  planLabels,""", 1)
s = s.rstrip() + """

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
"""
open(p, 'w').write(s)
print('ok')
