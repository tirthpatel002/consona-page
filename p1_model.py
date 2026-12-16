p = 'src/database/ui/timelineModel.ts'
s = open(p).read()

# --- axis ticks -------------------------------------------------------------------------------------------
anchor = "/** Where the scroll container has to sit so `today` is in view: a third in from the left edge. */"
add = '''export interface MonthBand {
  readonly at: number
  /** Days the month covers inside the axis. */
  readonly days: number
  readonly label: string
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

/** The step, in days, between ticks at each zoom: every day, every week, every month, every quarter. */
const TICK_STEP: Readonly<Record<Zoom, number>> = { day: 1, week: 7, month: 0, quarter: 0, year: 0 }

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
    // Whole weeks start on Monday; whole days just step through.
    let d = from
    if (step === 7) d += (8 - new Date(d * DAY).getUTCDay()) % 7
    for (; d <= to; d += step) {
      const date = new Date(d * DAY)
      const monthStart = date.getUTCDate() === 1
      push(d, String(date.getUTCDate()), monthStart)
    }
    return out
  }
  for (let d = from; d <= to; d++) {
    const date = new Date(d * DAY)
    if (d !== from && date.getUTCDate() !== 1) continue
    const month = date.getUTCMonth()
    const quarterStart = month % 3 === 0
    if (zoom === 'month') push(d, date.toLocaleString('en', { month: 'short', timeZone: 'UTC' }), true)
    else if (quarterStart) push(d, `Q${String(month / 3 + 1)}`, true)
  }
  return out
}

/** The colour a row's bar takes from the view's `colourBy` select or status property. */
export function barColour(
  schema: { readonly properties: readonly { readonly id: string; readonly type: string; readonly config?: unknown }[] },
  colourBy: string,
  values: Readonly<Record<string, unknown>>,
): string | null {
  const property = schema.properties.find((p) => p.id === colourBy)
  if (!property || (property.type !== 'select' && property.type !== 'status')) return null
  const chosen = values[colourBy]
  const ids = Array.isArray(chosen) ? chosen.map(String) : chosen === undefined || chosen === null ? [] : [String(chosen)]
  const config = property.config as { options?: readonly { id: string; color?: string }[] } | undefined
  for (const id of ids) {
    const option = config?.options?.find((o) => o.id === id)
    if (option?.color) return option.color
  }
  return null
}

'''
assert anchor in s
s = s.replace(anchor, add + anchor, 1)

# --- opening scroll includes today ------------------------------------------------------------------------
old = """export function openingScrollLeft(
  from: number,
  bars: readonly Bar[],
  today: number,
  pxPerDay: number,
): number {
  const first = bars.reduce<number | null>((min, b) => (min === null || b.start < min ? b.start : min), null)
  const day = first ?? today
  return Math.max(0, Math.round((day - from) * pxPerDay) - 8)
}"""
new = """export function openingScrollLeft(
  from: number,
  bars: readonly Bar[],
  today: number,
  pxPerDay: number,
): number {
  const first = bars.reduce<number | null>((min, b) => (min === null || b.start < min ? b.start : min), null)
  // Today stays in view too, so the today line is on screen when the view opens.
  const day = first === null ? today : Math.min(first, today)
  return Math.max(0, Math.round((day - from) * pxPerDay) - 8)
}"""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('model patched')
