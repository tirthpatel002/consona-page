import type { DateValue, StoredRow } from '../types'

const DAY = 86_400_000
export const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)
const dayMs = (iso: string): number => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)

/** Days shown for a month: whole weeks that cover it. `weekStart` 0 is Sunday, 1 is Monday. */
export function monthDays(year: number, month: number, weekStart: 0 | 1 = 0): string[] {
  const first = Date.UTC(year, month, 1)
  const offset = (new Date(first).getUTCDay() - weekStart + 7) % 7
  const last = Date.UTC(year, month + 1, 0)
  const total = Math.ceil((offset + new Date(last).getUTCDate()) / 7) * 7
  return Array.from({ length: total }, (_, i) => isoDay(first - offset * DAY + i * DAY))
}

/** The seven days of the week that holds `iso`. */
export function weekDays(iso: string, weekStart: 0 | 1 = 0): string[] {
  const ms = dayMs(iso)
  const offset = (new Date(ms).getUTCDay() - weekStart + 7) % 7
  return Array.from({ length: 7 }, (_, i) => isoDay(ms - offset * DAY + i * DAY))
}

/** Whether an ISO date falls on Saturday (6) or Sunday (0). */
export function isWeekendDay(iso: string): boolean {
  const dow = new Date(dayMs(iso)).getUTCDay()
  return dow === 0 || dow === 6
}

/** Rows by each day they cover (a date range covers every day from start to end, up to a year). */
export function rowsByDay(
  rows: readonly StoredRow[],
  propertyId: string,
  visible: ReadonlySet<string>,
): Map<string, StoredRow[]> {
  const out = new Map<string, StoredRow[]>()
  for (const row of rows) {
    const v = row.values[propertyId] as DateValue | undefined
    if (!v) continue
    const from = dayMs(v.start)
    const to = v.end ? Math.min(dayMs(v.end), from + 366 * DAY) : from
    for (let t = from; t <= Math.max(from, to); t += DAY) {
      const key = isoDay(t)
      if (!visible.has(key)) continue
      const list = out.get(key) ?? []
      list.push(row)
      out.set(key, list)
    }
  }
  return out
}

export interface WeekSpanSegment {
  readonly row: StoredRow
  readonly startCol: number
  readonly span: number
  readonly lane: number
  readonly continuesLeft: boolean
  readonly continuesRight: boolean
}

/**
 * Computes continuous horizontal multi-day bar segments for one week row (greedy interval packing into lanes).
 * Only rows whose date range spans more than 1 day are returned as spanning bars; single-day rows stay in day cells.
 */
export function weekSpanSegments(
  week: readonly string[],
  rows: readonly StoredRow[],
  propertyId: string,
): {
  readonly segments: readonly WeekSpanSegment[]
  readonly laneCount: number
  readonly multiDayIds: ReadonlySet<string>
} {
  if (week.length === 0) return { segments: [], laneCount: 0, multiDayIds: new Set() }
  const firstDay = week[0] as string
  const lastDay = week[week.length - 1] as string
  const raw: { row: StoredRow; startCol: number; endCol: number; continuesLeft: boolean; continuesRight: boolean }[] =
    []
  const multiDayIds = new Set<string>()

  for (const row of rows) {
    const v = row.values[propertyId] as DateValue | undefined
    if (!v?.start || !v.end) continue
    const startIso = v.start.slice(0, 10)
    const endIso = v.end.slice(0, 10)
    if (endIso <= startIso) continue
    multiDayIds.add(row.id)
    if (endIso < firstDay || startIso > lastDay) continue
    let startCol = -1
    let endCol = -1
    for (let i = 0; i < week.length; i++) {
      const d = week[i] as string
      if (d >= startIso && d <= endIso) {
        if (startCol === -1) startCol = i
        endCol = i
      }
    }
    if (startCol === -1 || endCol === -1) continue
    raw.push({
      row,
      startCol,
      endCol,
      continuesLeft: startIso < firstDay,
      continuesRight: endIso > lastDay,
    })
  }

  raw.sort((a, b) => a.startCol - b.startCol || b.endCol - b.startCol - (a.endCol - a.startCol))
  const laneEnds: number[] = []
  const segments: WeekSpanSegment[] = []
  for (const item of raw) {
    let lane = laneEnds.findIndex((endCol) => endCol < item.startCol)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(item.endCol)
    } else {
      laneEnds[lane] = item.endCol
    }
    segments.push({
      row: item.row,
      startCol: item.startCol,
      span: item.endCol - item.startCol + 1,
      lane,
      continuesLeft: item.continuesLeft,
      continuesRight: item.continuesRight,
    })
  }
  return { segments, laneCount: laneEnds.length, multiDayIds }
}

/** The date value after moving a row's date so it starts on `day`; the length and any time of day stay. */
export function moveDate(value: DateValue | undefined, day: string): DateValue {
  if (!value) return { start: day }
  const time = value.start.length > 10 ? value.start.slice(10) : ''
  const shift = dayMs(day) - dayMs(value.start)
  const end = value.end
    ? isoDay(dayMs(value.end) + shift) + (value.end.length > 10 ? value.end.slice(10) : '')
    : undefined
  return { ...value, start: day + time, ...(end ? { end } : {}) }
}

/** Updates the end date of an event by dragging its right edge onto `endDay` (clamped to >= start). */
export function resizeDateEnd(value: DateValue | undefined, endDay: string): DateValue | null {
  if (!value) return null
  const startDay = value.start.slice(0, 10)
  if (endDay <= startDay) {
    const { end: _drop, ...rest } = value
    return rest
  }
  const timeSuffix =
    value.start.length > 10 ? (value.end && value.end.length > 10 ? value.end.slice(10) : value.start.slice(10)) : ''
  return { ...value, end: endDay + timeSuffix }
}

export function shiftMonth(year: number, month: number, by: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month + by, 1))
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() }
}

/** The day a calendar opens on: today when the data spans it, otherwise the nearest day that has data. */
export function openingMonth(todayIso: string, days: readonly string[]): string {
  const sorted = [...days].filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d)).sort()
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (!first || !last) return todayIso
  const today = todayIso.slice(0, 10)
  if (today < first.slice(0, 10)) return first.slice(0, 10)
  if (today > last.slice(0, 10)) return last.slice(0, 10)
  return today
}
