import type { DateValue, StoredRow } from '../types'

const DAY = 86_400_000
export const dayOf = (iso: string): number => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)
export const isoOfDay = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10)

export type Zoom = 'day' | 'week' | 'month' | 'quarter' | 'year'
/** Zoom levels in the order the picker shows them, with the label each one reads as. */
export const ZOOMS: readonly { readonly id: Zoom; readonly label: string }[] = [
  { id: 'day', label: 'Days' },
  { id: 'week', label: 'Weeks' },
  { id: 'month', label: 'Months' },
  { id: 'quarter', label: 'Quarters' },
  { id: 'year', label: 'Years' },
]
export const PX_PER_DAY: Readonly<Record<Zoom, number>> = { day: 40, week: 16, month: 5, quarter: 2, year: 0.8 }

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

/** The days the axis covers: all bars plus today, with a margin, and at least a month. */
export function axisRange(bars: readonly Bar[], today: number): { from: number; to: number } {
  let from = today - 7
  let to = today + 30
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
export const MIN_TICK_GAP_PX = 56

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
export function openingScrollLeft(from: number, bars: readonly Bar[], today: number, pxPerDay: number): number {
  const first = bars.reduce<number | null>((min, b) => (min === null || b.start < min ? b.start : min), null)
  const day = first ?? today
  return Math.max(0, Math.round((day - from) * pxPerDay) - 8)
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
