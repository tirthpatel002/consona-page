import type { DateValue, StoredRow } from '../types'

const DAY = 86_400_000
export const dayOf = (iso: string): number => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)
export const isoOfDay = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10)

export type Zoom = 'day' | 'week' | 'month'
export const PX_PER_DAY: Readonly<Record<Zoom, number>> = { day: 40, week: 16, month: 5 }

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

/** Month labels with their offset in days from the start of the axis. */
export function monthTicks(from: number, to: number): { label: string; at: number }[] {
  const out: { label: string; at: number }[] = []
  for (let d = from; d <= to; d++) {
    const date = new Date(d * DAY)
    if (d === from || date.getUTCDate() === 1)
      out.push({
        label: date.toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
        at: d - from,
      })
  }
  return out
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
