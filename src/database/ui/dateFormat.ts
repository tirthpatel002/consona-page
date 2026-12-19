import type { DateFormatOption } from '../types'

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
const pad2 = (n: number): string => String(n).padStart(2, '0')

function formatSingle(p: DateParts, format?: DateFormatOption, nowMs?: number): string {
  const tail = p.time === null ? '' : ` ${p.time}`
  if (format === 'iso') return `${String(p.year)}-${pad2(p.month)}-${pad2(p.day)}${tail}`
  if (format === 'us') return `${pad2(p.month)}/${pad2(p.day)}/${String(p.year)}${tail}`
  if (format === 'eu') return `${pad2(p.day)}/${pad2(p.month)}/${String(p.year)}${tail}`
  if (format === 'relative') {
    const today = new Date(nowMs ?? Date.now())
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
    const targetUtc = Date.UTC(p.year, p.month - 1, p.day)
    const diff = Math.round((targetUtc - todayUtc) / 86_400_000)
    if (diff === 0) return `Today${tail}`
    if (diff === 1) return `Tomorrow${tail}`
    if (diff === -1) return `Yesterday${tail}`
    if (diff > 1 && diff <= 14) return `In ${String(diff)} days${tail}`
    if (diff < -1 && diff >= -14) return `${String(Math.abs(diff))} days ago${tail}`
  }
  return `${dayMonth(p)}, ${String(p.year)}${p.time === null ? '' : `, ${p.time}`}`
}

/**
 * How a stored date reads to a person: "Feb 19, 2027", "Jan 19 → 21, 2027",
 * "Jan 19 → Feb 3, 2027" and "Dec 30, 2026 → Jan 2, 2027". A time is kept when the value carries one.
 */
export function formatDateText(
  value: { readonly start: string; readonly end?: string } | null | undefined,
  options?: { readonly format?: DateFormatOption; readonly now?: number },
): string {
  if (!value?.start) return ''
  const a = parts(value.start)
  if (!a) return value.start
  const fmt = options?.format
  if (fmt) {
    const b = value.end ? parts(value.end) : null
    if (!b) return formatSingle(a, fmt, options?.now)
    return `${formatSingle(a, fmt, options?.now)} → ${formatSingle(b, fmt, options?.now)}`
  }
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

/** Relative timestamp for feed posts ("Just now", "5m ago", "2h ago", "3d ago", or formatted date). */
export function formatRelativeTime(ms: number, now = Date.now()): string {
  if (!Number.isFinite(ms)) return ''
  const diffSec = Math.floor((now - ms) / 1000)
  if (diffSec < 60) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${String(diffMin)}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${String(diffHr)}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${String(diffDay)}d ago`
  return formatDateText({ start: new Date(ms).toISOString().slice(0, 10) })
}
