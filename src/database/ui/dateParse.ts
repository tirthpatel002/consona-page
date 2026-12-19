const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const pad = (n: number) => String(n).padStart(2, '0')

const iso = (y: number, m: number, d: number): string | null => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const probe = new Date(y, m - 1, d)
  if (probe.getFullYear() !== y || probe.getMonth() !== m - 1 || probe.getDate() !== d) return null
  return `${String(y)}-${pad(m)}-${pad(d)}`
}

const monthIndex = (word: string): number => {
  const clean = word.replace(/[.,]/g, '').toLowerCase()
  const full = MONTHS.findIndex((m) => m === clean)
  if (full >= 0) return full + 1
  const short = MONTHS.findIndex((m) => m.slice(0, 3) === clean)
  return short >= 0 ? short + 1 : 0
}

const shift = (from: string, days: number): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  d.setDate(d.getDate() + days)
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * Reads the date a person types. Only forms that cannot be read two ways are accepted: an ISO date, a
 * month written as a name, "today"/"tomorrow"/"yesterday", or a weekday. "3/4/2027" is refused on
 * purpose, because half the world reads it as March and the other half as April.
 */
export function parseTypedDate(text: string, today: string): string | null {
  const raw = text.trim().toLowerCase()
  if (raw === '') return null
  if (raw === 'today' || raw === 'now') return today
  if (raw === 'tomorrow') return shift(today, 1)
  if (raw === 'yesterday') return shift(today, -1)

  const weekday = WEEKDAYS.findIndex((w) => w === raw || w.slice(0, 3) === raw)
  if (weekday >= 0) {
    const base = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today)
    if (!base) return null
    const d = new Date(Number(base[1]), Number(base[2]) - 1, Number(base[3]))
    const ahead = (weekday - d.getDay() + 7) % 7
    d.setDate(d.getDate() + ahead)
    return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }

  const isoTyped = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw)
  if (isoTyped) return iso(Number(isoTyped[1]), Number(isoTyped[2]), Number(isoTyped[3]))

  // "4 mar 2027" and "mar 4 2027" and "mar 4, 2027"
  const words = raw.replace(/,/g, ' ').split(/\s+/).filter(Boolean)
  if (words.length === 3) {
    const [a, b, c] = words as [string, string, string]
    const year = /^\d{4}$/.test(c) ? Number(c) : 0
    if (year) {
      const first = Number(a)
      if (Number.isInteger(first) && first > 0) {
        const month = monthIndex(b)
        if (month) return iso(year, month, first)
      }
      const month = monthIndex(a)
      const day = Number(b)
      if (month && Number.isInteger(day) && day > 0) return iso(year, month, day)
    }
  }
  return null
}
