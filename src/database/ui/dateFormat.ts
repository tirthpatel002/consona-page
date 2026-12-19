const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

interface DateParts {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly time: string | null
}

/** Reads an ISO date, with or without a time, without going through Date: a stored day must not shift by timezone. */
function parts(iso: string): DateParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(iso.trim())
  if (!m) return null
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year: Number(m[1]), month, day, time: m[4] === undefined ? null : `${m[4]}:${m[5]}` }
}

const dayMonth = (p: DateParts): string => `${MONTHS[p.month - 1]} ${String(p.day)}`

/**
 * How a stored date reads to a person: "Feb 19, 2027", "Jan 19 → 21, 2027",
 * "Jan 19 → Feb 3, 2027" and "Dec 30, 2026 → Jan 2, 2027". A time is kept when the value carries one.
 */
export function formatDateText(value: { readonly start: string; readonly end?: string } | null | undefined): string {
  if (!value?.start) return ''
  const a = parts(value.start)
  if (!a) return value.start
  const tail = a.time === null ? '' : `, ${a.time}`
  const b = value.end ? parts(value.end) : null
  if (!b) return `${dayMonth(a)}, ${String(a.year)}${tail}`
  const tailB = b.time === null || b.time === a.time ? '' : `, ${b.time}`
  if (a.year === b.year && a.month === b.month && a.day === b.day) {
    // One day with two times reads as a time range on that day.
    const from = a.time === null ? '' : `, ${a.time}`
    return `${dayMonth(a)}, ${String(a.year)}${from}${b.time === null ? '' : ` → ${b.time}`}`
  }
  if (a.year === b.year && a.month === b.month) {
    return `${dayMonth(a)} → ${String(b.day)}, ${String(a.year)}${tail}${tailB}`
  }
  if (a.year === b.year) return `${dayMonth(a)} → ${dayMonth(b)}, ${String(a.year)}${tail}${tailB}`
  return `${dayMonth(a)}, ${String(a.year)} → ${dayMonth(b)}, ${String(b.year)}${tail}${tailB}`
}
