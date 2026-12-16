p = 'src/database/ui/timelineModel.ts'
s = open(p).read()

old = """export type Zoom = 'day' | 'week' | 'month' | 'quarter' | 'year'
/** Zoom levels in the order the picker shows them, with the label each one reads as. */
export const ZOOMS: readonly { readonly id: Zoom; readonly label: string }[] = [
  { id: 'day', label: 'Days' },
  { id: 'week', label: 'Weeks' },
  { id: 'month', label: 'Months' },
  { id: 'quarter', label: 'Quarters' },
  { id: 'year', label: 'Years' },
]
export const PX_PER_DAY: Readonly<Record<Zoom, number>> = { day: 40, week: 16, month: 5, quarter: 2, year: 0.8 }"""
new = """export type Zoom = 'fit' | 'day' | 'week' | 'month' | 'quarter' | 'year'
/** Zoom levels in the order the picker shows them, with the label each one reads as. */
export const ZOOMS: readonly { readonly id: Zoom; readonly label: string }[] = [
  { id: 'fit', label: 'Fit to dates' },
  { id: 'day', label: 'Days' },
  { id: 'week', label: 'Weeks' },
  { id: 'month', label: 'Months' },
  { id: 'quarter', label: 'Quarters' },
  { id: 'year', label: 'Years' },
]
export const PX_PER_DAY: Readonly<Record<Zoom, number>> = { fit: 8, day: 40, week: 16, month: 5, quarter: 2, year: 0.8 }

/** Pixels per day that put the whole date range in the visible width, within readable bounds. */
export function fitPx(from: number, to: number, viewportWidth: number): number {
  const days = Math.max(1, to - from + 1)
  const raw = (Math.max(viewportWidth, 240) - 16) / days
  return Math.min(40, Math.max(0.35, raw))
}"""
assert old in s, 'zooms'
s = s.replace(old, new, 1)

s = s.replace("""const TICK_STEP: Readonly<Record<Zoom, number>> = { day: 1, week: 7, month: 0, quarter: 0, year: 0 }""",
"""const TICK_STEP: Readonly<Record<Zoom, number>> = { fit: 0, day: 1, week: 7, month: 0, quarter: 0, year: 0 }""", 1)

s = s.replace("""    if (zoom === 'month') push(d, date.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), true)""",
"""    if (zoom === 'month' || zoom === 'fit')
      push(d, date.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), true)""", 1)
open(p, 'w').write(s)
print('model ok')

p = 'src/database/ui/timeline.tsx'
s = open(p).read()
s = s.replace("""  axisTicks,
  barColour,""", """  axisTicks,
  barColour,
  fitPx,""", 1)

old = """  // Hooks stay above the early return; these are safe to compute without a date property.
  const px = PX_PER_DAY[zoom]
  const bars = dateProp ? barsOf(rows, dateProp.id) : []
  const today = dayOf(new Date(now).toISOString())
  // Open on the first project rather than on the empty weeks before it.
  const openAt = openingScrollLeft(axisRange(bars, today).from, bars, today, px, true)"""
new = """  // Hooks stay above the early return; these are safe to compute without a date property.
  const bars = dateProp ? barsOf(rows, dateProp.id) : []
  const today = dayOf(new Date(now).toISOString())
  const { from, to } = axisRange(bars, today)
  // Fit puts the whole date range in the visible width, so no row with dates is off-screen.
  const px = zoom === 'fit' ? fitPx(from, to, viewWidth) : PX_PER_DAY[zoom]
  // Open on the first project rather than on the empty weeks before it.
  const openAt = openingScrollLeft(from, bars, today, px, true)"""
assert old in s, 'hooks'
s = s.replace(old, new, 1)

old = """  if (!dateProp) return <p className="page-db__muted">Add a date property to use the timeline.</p>
  const { from, to } = axisRange(bars, today)
  const width = (to - from + 1) * px"""
new = """  if (!dateProp) return <p className="page-db__muted">Add a date property to use the timeline.</p>
  const width = (to - from + 1) * px"""
assert old in s, 'range dup'
s = s.replace(old, new, 1)

# The name goes beside the bar whenever the bar cannot hold it, whatever the row column is doing.
old = """              const single = live.start === live.end
              const barWidth = single ? Math.max(px, 14) : (live.end - live.start + 1) * px
              // A bar too narrow to hold its name shows the name beside it, where it stays readable.
              const narrow = barWidth < 72"""
new = """              const single = live.start === live.end
              const barWidth = single ? Math.max(px, 14) : (live.end - live.start + 1) * px
              // A bar that cannot hold its whole name shows the name beside it rather than clipping it.
              const nameWidth = name(b.id).length * 6.6 + 14
              const narrow = barWidth < 72 || barWidth < nameWidth"""
assert old in s, 'narrow calc'
s = s.replace(old, new, 1)

s = s.replace("""              {narrow && !showNames ? (""", """              {narrow ? (""", 1)
open(p, 'w').write(s)
print('view ok')

p = 'src/database/ui/database.css'
s = open(p).read()
old = """@media (max-width: 480px) {
  .page-db__tl-names {
    min-width: 6rem;
    max-width: 45vw;
  }
}"""
new = """@media (max-width: 480px) {
  .page-db__tl-names {
    min-width: 6rem;
    max-width: 55vw;
  }
  /* Two lines of name beat a name cut at twenty characters. */
  .page-db__tl-name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    white-space: normal;
    font-size: 0.75rem;
    line-height: 1.15;
    padding-top: 0.15rem;
  }
}"""
assert old in s, 'media'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('css ok')

# The example opens fitted to its dates.
p = 'ex/seed.mjs'
s = open(p).read()
s = s.replace("""    options: { zoom: 'week', dateProperty: 'target', colourBy: 'status' },""",
"""    options: { zoom: 'fit', dateProperty: 'target', colourBy: 'status' },""", 1)
open(p, 'w').write(s)
print('seed ok')
