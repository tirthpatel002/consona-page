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
