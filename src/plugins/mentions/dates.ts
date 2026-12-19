import type { MentionSuggestionItem } from './types'

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

const pad2 = (n: number): string => String(n).padStart(2, '0')

/** Formats a local Date into strict `YYYY-MM-DD`. */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** Parses strict `YYYY-MM-DD` into a local midday Date, rejecting invalid calendar dates like 2026-02-31. */
export function parseIsoDate(iso: string): Date | null {
  const match = ISO_DATE.exec(iso.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(year, month - 1, day, 12, 0, 0, 0)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return date
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, 12, 0, 0, 0)
}

/** Formats an ISO `YYYY-MM-DD` date into a friendly relative label (`Today`, `Tomorrow`, `Yesterday`, or `Dec 19, 2026`). */
export function formatRelativeDate(iso: string, now: Date = new Date()): string {
  const parsed = parseIsoDate(iso)
  if (!parsed) return iso
  const todayIso = toIsoDate(now)
  if (iso === todayIso) return 'Today'
  if (iso === toIsoDate(addDays(now, 1))) return 'Tomorrow'
  if (iso === toIsoDate(addDays(now, -1))) return 'Yesterday'
  return `${MONTH_NAMES[parsed.getMonth()]} ${parsed.getDate()}, ${parsed.getFullYear()}`
}

/** Builds `@` date mention suggestions for `@today`, `@tomorrow`, `@yesterday`, or an explicit `YYYY-MM-DD` query. */
export function suggestDateMentions(query: string, now: Date = new Date()): MentionSuggestionItem[] {
  const q = query.trim().toLowerCase()
  const out: MentionSuggestionItem[] = []
  const seen = new Set<string>()

  const explicit = parseIsoDate(q)
  if (explicit) {
    const iso = toIsoDate(explicit)
    seen.add(iso)
    out.push({
      type: 'mention',
      group: 'Dates',
      kind: 'date',
      id: `date:${iso}`,
      label: formatRelativeDate(iso, now),
      date: iso,
      subtitle: iso,
    })
  }

  const presets: readonly { readonly keyword: string; readonly label: string; readonly offset: number }[] = [
    { keyword: 'today', label: 'Today', offset: 0 },
    { keyword: 'tomorrow', label: 'Tomorrow', offset: 1 },
    { keyword: 'yesterday', label: 'Yesterday', offset: -1 },
  ]

  for (const preset of presets) {
    if (q !== '' && !preset.keyword.includes(q) && !preset.label.toLowerCase().includes(q)) continue
    const iso = toIsoDate(addDays(now, preset.offset))
    if (seen.has(iso)) continue
    seen.add(iso)
    out.push({
      type: 'mention',
      group: 'Dates',
      kind: 'date',
      id: `date:${iso}`,
      label: preset.label,
      date: iso,
      subtitle: iso,
    })
  }

  return out
}
