import { describe, expect, it } from 'vitest'
import {
  applyDragDelta,
  barRectFromLayout,
  barsNearEdgeSpan,
  buildColumns,
  columnWindow,
  contrastInk,
  defaultCellWidth,
  dependencyCubicPath,
  dependencyTipStroke,
  fitCellWidth,
  formatGanttDateTime,
  outlinedDependencyArrowPath,
  parentBandsFromColumns,
  parentBandsInWindow,
  pxToTime,
  rangeFromColumns,
  resolveBarInk,
  rowWindow,
  segmentDependencyStroke,
  shiftDependentRows,
  softBarFill,
  timeToPx,
  toLocalIsoDate,
  toMs,
  type GanttViewRange,
  type ShiftRowSpan,
} from './index'

describe('pure gantt timeline engine', () => {
  it('builds calendar-aligned columns across all 6 zoom presets', () => {
    const anchor = new Date(2027, 0, 15, 0, 0, 0, 0)
    const presets: readonly GanttViewRange[] = ['fit', 'day', 'week', 'month', 'quarter', 'year']
    for (const preset of presets) {
      const cols = buildColumns(preset, {
        anchor,
        now: anchor,
        coverStartMs: toMs('2027-01-10'),
        coverEndMs: toMs('2027-02-20'),
      })
      expect(cols.length).toBeGreaterThan(0)
      const range = rangeFromColumns(cols)
      expect(range.endMs).toBeGreaterThan(range.startMs)
      const cw = preset === 'fit' ? fitCellWidth(cols.length, 800) : defaultCellWidth(preset)
      const mid = (range.startMs + range.endMs) / 2
      const px = timeToPx(mid, range.startMs, cw, preset)
      const back = pxToTime(px, range.startMs, cw, preset)
      expect(Math.abs(back - mid)).toBeLessThan(60_000)
      expect(formatGanttDateTime(mid, preset).length).toBeGreaterThan(0)
    }
  })

  it('virtualizes rows and columns safely even when scrollLeft exceeds total width', () => {
    const rw = rowWindow(400, 320, 200, 40, 4)
    expect(rw.startIndex).toBe(6)
    expect(rw.endIndex).toBe(22)
    expect(rw.offsetPx).toBe(240)

    const cols = buildColumns('year', { anchor: new Date(2027, 0, 1) })
    const cw = columnWindow(99999, 600, 100, cols.length)
    expect(cw.endIndex).toBeGreaterThan(cw.startIndex)

    const bands = parentBandsFromColumns(cols, 100)
    expect(bands.length).toBeGreaterThan(0)
    expect(parentBandsInWindow(bands, 0, 600).length).toBeGreaterThan(0)
  })

  it('snaps drag move and resize cleanly', () => {
    const anchor = new Date(2027, 0, 1)
    const cols = buildColumns('month', { anchor })
    const { startMs } = rangeFromColumns(cols)
    const cw = defaultCellWidth('month')
    const moved = applyDragDelta(
      {
        type: 'move',
        startLeft: cw * 5,
        startWidth: cw * 3,
        originalDurationMs: 3 * 86_400_000,
        originalDurationCells: 3,
      },
      cw * 2,
      cw,
      'month',
      cols.length * cw,
      startMs,
    )
    expect(moved.left).toBe(cw * 7)
    expect(moved.width).toBe(cw * 3)
  })
})

describe('gantt bar colors and dependency geometry', () => {
  it('computes soft OKLab fills and WCAG contrast ink', () => {
    expect(softBarFill('#2563eb', 24)).toContain('color-mix(in oklab, #2563eb 24%')
    expect(contrastInk('#111827')).toBe('#ffffff')
    expect(contrastInk('#fde047')).toBe('#111827')
    expect(resolveBarInk('')).toBe('#ffffff')
  })

  it('segments dependency strokes with crossing bar contrast ink and draws open arrowheads', () => {
    expect(dependencyCubicPath(10, 20, 200, 100)).toMatch(/^M 10 20 C /)
    expect(outlinedDependencyArrowPath(10, 20, 200, 100)).toContain('M 200 100 L ')

    const blocker = barRectFromLayout('mid', { left: 80, width: 80 }, 1, 40, 28, { fill: '#111827', ink: '#ffffff' })
    const clearSegs = segmentDependencyStroke(10, 20, 220, 20, [blocker], { ignoreIds: ['a', 'b'] })
    expect(clearSegs).toHaveLength(1)
    expect(clearSegs[0]?.crossing).toBe(false)

    const crossingSegs = segmentDependencyStroke(10, 20, 220, 100, [blocker], { ignoreIds: ['a', 'b'] })
    expect(crossingSegs.some((s) => s.crossing && s.crossingBarId === 'mid' && s.crossingInk === '#ffffff')).toBe(true)
    expect(barsNearEdgeSpan([blocker], 10, 220)).toHaveLength(1)
    expect(dependencyTipStroke(100, 60, [blocker], '#666')).toBe('#ffffff')
  })
})

describe('dependency auto-shifting', () => {
  const day = (iso: string) => toMs(iso)
  const iso = (ms: number) => toLocalIsoDate(new Date(ms))

  const rows: readonly ShiftRowSpan[] = [
    // Mon Jan 4 -> Thu Jan 7 (exclusive Fri Jan 8)
    { id: 'a', startMs: day('2027-01-04'), endMs: day('2027-01-08'), dependsOn: [] },
    // Fri Jan 8 -> Tue Jan 12 (exclusive Wed Jan 13), depends on a
    { id: 'b', startMs: day('2027-01-08'), endMs: day('2027-01-13'), dependsOn: ['a'] },
    // Thu Jan 14 -> Fri Jan 15 (exclusive Sat Jan 16), depends on b (1-day gap)
    { id: 'c', startMs: day('2027-01-14'), endMs: day('2027-01-16'), dependsOn: ['b'] },
  ]

  it('returns empty array when mode is none', () => {
    expect(
      shiftDependentRows(rows, 'a', day('2027-01-04'), day('2027-01-08'), day('2027-01-07'), day('2027-01-11'), {
        mode: 'none',
      }),
    ).toEqual([])
  })

  it('cascades overlapping successors in shift_overlap mode and skips weekends when requested', () => {
    // Move A so it ends Sat Jan 9 (exclusive) -> B overlaps (Jan 8 < Jan 9).
    // With avoidWeekends, B pushes to Mon Jan 11 -> exclusive Jan 16, which overlaps C (Jan 14 < Jan 16) -> C pushes to Mon Jan 18!
    const shifted = shiftDependentRows(
      rows,
      'a',
      day('2027-01-04'),
      day('2027-01-08'),
      day('2027-01-05'),
      day('2027-01-09'),
      { mode: 'shift_overlap', avoidWeekends: true },
    )
    expect(shifted.map((s) => ({ id: s.id, start: iso(s.startMs), end: iso(s.endMs) }))).toEqual([
      { id: 'b', start: '2027-01-11', end: '2027-01-16' },
      { id: 'c', start: '2027-01-18', end: '2027-01-20' },
    ])
  })

  it('maintains gap in maintain_gap mode and handles cycles safely', () => {
    const shifted = shiftDependentRows(
      rows,
      'a',
      day('2027-01-04'),
      day('2027-01-08'),
      day('2027-01-06'),
      day('2027-01-10'),
      { mode: 'maintain_gap' },
    )
    expect(shifted.map((s) => ({ id: s.id, start: iso(s.startMs), end: iso(s.endMs) }))).toEqual([
      { id: 'b', start: '2027-01-10', end: '2027-01-15' },
      { id: 'c', start: '2027-01-16', end: '2027-01-18' },
    ])

    const cyclic: readonly ShiftRowSpan[] = [
      { id: 'x', startMs: day('2027-01-04'), endMs: day('2027-01-06'), dependsOn: ['y'] },
      { id: 'y', startMs: day('2027-01-06'), endMs: day('2027-01-08'), dependsOn: ['x'] },
    ]
    const cycRes = shiftDependentRows(
      cyclic,
      'x',
      day('2027-01-04'),
      day('2027-01-06'),
      day('2027-01-06'),
      day('2027-01-08'),
      { mode: 'shift_overlap' },
    )
    expect(cycRes).toHaveLength(1)
    expect(cycRes[0]?.id).toBe('y')
  })
})
