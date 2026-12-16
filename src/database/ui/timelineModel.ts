import type { DateValue, StoredRow } from '../types'

const DAY = 86_400_000
export const dayOf = (iso: string): number => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)
export const isoOfDay = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10)

export type Zoom = 'fit' | 'day' | 'week' | 'month' | 'quarter' | 'year'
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
}

/** Reads a stored zoom option, falling back to weeks for anything unrecognised. */
export function zoomOf(value: unknown): Zoom {
  return ZOOMS.some((z) => z.id === value) ? (value as Zoom) : 'week'
}

export interface Bar {
  readonly id: string
  /** First day, as days since the epoch. */
  readonly start: number
  /** Last day, inclusive. */
  readonly end: number
}

export function barsOf(rows: readonly StoredRow[], propertyId: string): Bar[] {
  const out: Bar[] = []
  for (const row of rows) {
    const v = row.values[propertyId] as DateValue | undefined
    if (!v) continue
    const start = dayOf(v.start)
    const end = v.end ? Math.max(start, dayOf(v.end)) : start
    out.push({ id: row.id, start, end })
  }
  return out
}

/**
 * The days the axis covers: every bar with a margin, so the projects fill the view instead of a plan for next
 * quarter opening on weeks of empty space. Today is included only when the projects already reach it; when it
 * sits outside, the today marker pins to the edge of the view. With no dated rows the axis is today plus a month.
 */
export function axisRange(bars: readonly Bar[], today: number): { from: number; to: number } {
  if (bars.length === 0) return { from: today - 7, to: today + 30 }
  let from = Infinity
  let to = -Infinity
  for (const b of bars) {
    from = Math.min(from, b.start - 3)
    to = Math.max(to, b.end + 7)
  }
  return { from, to }
}

/** Moves or resizes a bar by whole days. `edge` is which part was dragged. */
export function dragBar(bar: Bar, edge: 'move' | 'start' | 'end', deltaDays: number): { start: number; end: number } {
  if (edge === 'move') return { start: bar.start + deltaDays, end: bar.end + deltaDays }
  if (edge === 'start') return { start: Math.min(bar.start + deltaDays, bar.end), end: bar.end }
  return { start: bar.start, end: Math.max(bar.end + deltaDays, bar.start) }
}

/** The date value for new bounds. A one-day bar stays a single date. Times of day on the start are kept. */
export function withBounds(value: DateValue | undefined, start: number, end: number): DateValue {
  const time = value && value.start.length > 10 ? value.start.slice(10) : ''
  const endTime = value?.end && value.end.length > 10 ? value.end.slice(10) : ''
  const { end: _drop, ...rest } = value ?? { start: '' }
  return { ...rest, start: isoOfDay(start) + time, ...(end > start ? { end: isoOfDay(end) + endTime } : {}) }
}

/** The smallest gap two axis labels may have before one is dropped, so labels never overlap. */
export const MIN_TICK_GAP_PX = 36

/**
 * Month labels with their offset in days from the start of the axis. Pass the pixels-per-day of the current
 * zoom to drop labels that would sit closer than `MIN_TICK_GAP_PX`, which is what keeps the axis readable on a
 * phone and at the wider zooms; leave it out and every month boundary gets a label.
 */
export function monthTicks(from: number, to: number, pxPerDay = 0): { label: string; at: number }[] {
  const out: { label: string; at: number }[] = []
  let lastLeft: number | null = null
  for (let d = from; d <= to; d++) {
    const date = new Date(d * DAY)
    if (d !== from && date.getUTCDate() !== 1) continue
    const at = d - from
    const left = at * pxPerDay
    if (pxPerDay > 0 && lastLeft !== null && left - lastLeft < MIN_TICK_GAP_PX) continue
    out.push({ label: date.toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }), at })
    lastLeft = left
  }
  return out
}

/**
 * Where the timeline opens: on the first project, not on the empty weeks before it. With no dated rows it
 * opens on today. A little margin keeps the first bar off the very edge.
 */
export function openingScrollLeft(
  from: number,
  bars: readonly Bar[],
  today: number,
  pxPerDay: number,
  withToday = false,
): number {
  const first = bars.reduce<number | null>((min, b) => (min === null || b.start < min ? b.start : min), null)
  // `withToday` keeps the today line on screen when the view opens; otherwise the projects lead.
  const day = first === null || withToday ? Math.min(first ?? today, today) : first
  return Math.max(0, Math.round((day - from) * pxPerDay) - 8)
}

export interface MonthBand {
  readonly at: number
  /** Days the month covers inside the axis. */
  readonly days: number
  readonly label: string
  /** Just the month, for a band too narrow to hold the year. */
  readonly short: string
}

/** One band per month the axis touches, so the scale reads as months even when the ticks are days. */
export function monthBands(from: number, to: number): MonthBand[] {
  const out: MonthBand[] = []
  for (let d = from; d <= to; d++) {
    const date = new Date(d * DAY)
    if (d !== from && date.getUTCDate() !== 1) continue
    const monthEnd = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0) / DAY
    const start = Math.max(d, from)
    const end = Math.min(monthEnd, to)
    out.push({
      at: start - from,
      days: end - start + 1,
      label: date.toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
      short: date.toLocaleString('en', { month: 'short', timeZone: 'UTC' }),
    })
  }
  return out
}

export interface AxisTick {
  /** Offset in days from the start of the axis. */
  readonly at: number
  readonly label: string
  /** A month boundary, drawn heavier than the ticks inside the month. */
  readonly major: boolean
}

/**
 * Whether today falls inside the visible slice of the axis. When it does not, only the arrow marker
 * speaks for it: a pill clamped at the edge would show as a sliver behind that marker.
 */
export function todayInWindow(todayLeft: number, scrolled: number, viewWidth: number): boolean {
  if (todayLeft < scrolled - 1) return false
  return viewWidth === 0 || todayLeft <= scrolled + viewWidth + 1
}

/** The step, in days, between ticks at each zoom: every day, every week, every month, every quarter. */
const TICK_STEP: Readonly<Record<Zoom, number>> = { fit: 0, day: 1, week: 7, month: 0, quarter: 0, year: 0 }

/**
 * Ticks along the axis at the step the zoom calls for, labelled the way the step reads: day numbers at day and
 * week zoom, month names at month zoom, quarters at quarter and year zoom. Ticks too close to the previous one
 * are dropped, so the scale stays readable on a phone.
 */
export function axisTicks(from: number, to: number, pxPerDay: number, zoom: Zoom): AxisTick[] {
  const out: AxisTick[] = []
  let lastLeft: number | null = null
  const push = (day: number, label: string, major: boolean) => {
    const at = day - from
    const left = at * pxPerDay
    if (lastLeft !== null && left - lastLeft < MIN_TICK_GAP_PX) return
    out.push({ at, label, major })
    lastLeft = left
  }
  const step = TICK_STEP[zoom]
  if (step > 0) {
    let d = from
    if (step === 7) d += (8 - new Date(d * DAY).getUTCDay()) % 7
    for (; d <= to; d += step) {
      const date = new Date(d * DAY)
      push(d, String(date.getUTCDate()), date.getUTCDate() === 1)
    }
    return out
  }
  for (let d = from; d <= to; d++) {
    const date = new Date(d * DAY)
    if (d !== from && date.getUTCDate() !== 1) continue
    const month = date.getUTCMonth()
    if (zoom === 'month' || zoom === 'fit')
      // The band above already names the month; a second month name on the tick row reads as two headers.
      push(d, '', true)
    else if (month % 3 === 0) push(d, `Q${String(month / 3 + 1)}`, true)
  }
  return out
}

export type LabelPlace = 'inside' | 'right' | 'left' | 'none'

export interface LabelPlacement {
  readonly where: LabelPlace
  /** Offset in pixels from the start of the axis. */
  readonly left: number
}

/** Roughly how wide a label is at the timeline's font size, used to decide where it can go. */
export function labelWidth(text: string): number {
  return text.length * 6.6 + 14
}

/**
 * Decides where each bar's name goes. A name that fits inside its bar stays there. Otherwise it goes to the
 * right of the bar, or to the left when the right side is taken or would run off the grid; a name that cannot be
 * placed without overlapping the previous one is dropped. On a phone the row column already names every row, so
 * no name is drawn beside a bar at all.
 */
export function planLabels(
  bars: readonly Bar[],
  nameOf: (id: string) => string,
  from: number,
  pxPerDay: number,
  gridWidth: number,
  phone: boolean,
): Map<string, LabelPlacement> {
  const out = new Map<string, LabelPlacement>()
  let occupied = -Infinity
  const ordered = [...bars].sort((a, b) => a.start - b.start || a.end - b.end)
  for (const b of ordered) {
    const barLeft = (b.start - from) * pxPerDay
    const barWidth = b.start === b.end ? Math.max(pxPerDay, 14) : (b.end - b.start + 1) * pxPerDay
    const width = labelWidth(nameOf(b.id))
    if (barWidth >= width + 8) {
      out.set(b.id, { where: 'inside', left: barLeft })
      occupied = Math.max(occupied, barLeft + barWidth)
      continue
    }
    if (phone) {
      out.set(b.id, { where: 'none', left: barLeft })
      continue
    }
    const rightStart = barLeft + barWidth + 6
    if (rightStart > occupied + 8 && rightStart + width <= gridWidth) {
      out.set(b.id, { where: 'right', left: rightStart })
      occupied = rightStart + width
      continue
    }
    const leftStart = barLeft - width - 6
    if (leftStart >= 0 && leftStart > occupied + 8) {
      out.set(b.id, { where: 'left', left: leftStart })
      occupied = leftStart + width
      continue
    }
    out.set(b.id, { where: 'none', left: barLeft })
  }
  return out
}

/** The colour a row's bar takes from the view's colour-by select or status property. */
export function barColour(
  schema: { readonly properties: readonly { readonly id: string; readonly type: string; readonly config?: unknown }[] },
  colourBy: string,
  values: Readonly<Record<string, unknown>>,
): string | null {
  const property = schema.properties.find((p) => p.id === colourBy)
  if (!property || (property.type !== 'select' && property.type !== 'status')) return null
  const chosen = values[colourBy]
  const ids = Array.isArray(chosen)
    ? chosen.map(String)
    : chosen === undefined || chosen === null
      ? []
      : [String(chosen)]
  const config = property.config as { options?: readonly { id: string; color?: string }[] } | undefined
  for (const id of ids) {
    const option = config?.options?.find((o) => o.id === id)
    if (option?.color) return option.color
  }
  return null
}

/** Where the scroll container has to sit so `today` is in view: a third in from the left edge. */
export function todayScrollLeft(from: number, today: number, pxPerDay: number, viewportWidth: number): number {
  const offset = (today - from) * pxPerDay
  return Math.max(0, Math.round(offset - viewportWidth / 3))
}

export interface Link {
  readonly from: string
  readonly to: string
  readonly fromEnd: number
  readonly toStart: number
  /** The blocked item starts before the blocker ends. */
  readonly conflict: boolean
}

/** Arrows from each blocker to the item it blocks. `blockedBy` gives the ids an item waits for. */
export function dependencyLinks(
  bars: readonly Bar[],
  blockedBy: (id: string) => readonly string[] | undefined,
): Link[] {
  const byId = new Map(bars.map((b) => [b.id, b]))
  const out: Link[] = []
  for (const b of bars)
    for (const blocker of blockedBy(b.id) ?? []) {
      const from = byId.get(blocker)
      if (!from || from.id === b.id) continue
      out.push({ from: from.id, to: b.id, fromEnd: from.end, toStart: b.start, conflict: b.start <= from.end })
    }
  return out
}
