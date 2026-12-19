/**
 * Pure timeline geometry: columns, unit-aware px<->time, snap move/resize, virtualization,
 * edge autoscroll, and dependency auto-shifting. Zero React, zero external dependencies.
 *
 * Conversions use calendar cell units (hour / day / week / month) so geometry stays aligned with
 * buildColumns across DST transitions.
 */

import type {
  GanttBarLayout,
  GanttCellUnit,
  GanttColumn,
  GanttDragSession,
  GanttDragType,
  GanttTimeValue,
  GanttViewRange,
  ShiftDependentOptions,
  ShiftResult,
  ShiftRowSpan,
} from './types'

const MS_MINUTE = 60_000
const MS_HOUR = 3_600_000
const MS_DAY = 86_400_000
const MS_WEEK = 7 * MS_DAY
const MS_MONTH_AVG = 30 * MS_DAY

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/** Coerce Date | number | ISO string to epoch milliseconds. Invalid -> NaN. */
export function toMs(value: GanttTimeValue): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return value
  // Parse YYYY-MM-DD in local midnight so local calendar columns line up with ISO date strings.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 0, 0, 0, 0).getTime()
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

/** Format a local Date as YYYY-MM-DD. */
export function toLocalIsoDate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Start of local calendar day. */
export function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

/** Start of local ISO week (Monday). */
export function startOfWeek(date: Date): Date {
  const d = startOfDay(date)
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  return d
}

/** Start of local calendar month. */
export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0)
}

/** Add days to a date (local calendar). */
export function addDays(date: Date, days: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

/** Add hours to a date (epoch ms — used for day-view hour columns). */
export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * MS_HOUR)
}

/** Add calendar months to a date (first of target month when on month boundaries). */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date)
  const targetMonth = d.getMonth() + months
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(targetMonth)
  const daysInTarget = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, daysInTarget))
  return d
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

function formatDayLabel(d: Date): string {
  return `${MONTH_SHORT[d.getMonth()] ?? ''} ${String(d.getDate()).padStart(2, '0')}`
}

function formatHourLabel(d: Date): string {
  const h = d.getHours()
  const suffix = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 || 12
  return `${String(h12)}${suffix}`
}

function formatWeekDayLabel(d: Date): string {
  return `${WEEKDAY_SHORT[d.getDay()] ?? ''} ${String(d.getDate())}`
}

function formatMonthDayLabel(d: Date): string {
  return String(d.getDate())
}

/** ISO-8601 week number (week containing Thursday; Monday start). */
function isoWeekNumber(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const dayNum = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  return Math.ceil(((date.getTime() - yearStart.getTime()) / MS_DAY + 1) / 7)
}

function formatDayParentLabel(d: Date, viewRange: 'week' | 'month' | 'fit'): string {
  if (viewRange === 'week') {
    const weekStart = startOfWeek(d)
    return `${MONTH_SHORT[weekStart.getMonth()] ?? ''} (Week ${String(isoWeekNumber(weekStart))})`
  }
  return `${MONTH_SHORT[d.getMonth()] ?? ''} ${String(d.getFullYear())}`
}

function dayParentGroupKey(d: Date, viewRange: 'week' | 'month' | 'fit'): string {
  if (viewRange === 'week') return String(startOfWeek(d).getTime())
  return `${String(d.getFullYear())}-${String(d.getMonth())}`
}

/** Default cell width per view range. */
export function defaultCellWidth(viewRange: GanttViewRange): number {
  switch (viewRange) {
    case 'fit':
      return 28
    case 'day':
      return 56
    case 'week':
      return 120
    case 'month':
      return 48
    case 'quarter':
      return 96
    case 'year':
      return 104
  }
}

/** Compute pixels per cell so `columnCount` columns fit inside `viewportWidth`. */
export function fitCellWidth(columnCount: number, viewportWidth: number): number {
  const cols = Math.max(1, columnCount)
  const usable = Math.max(240, viewportWidth) - 8
  return Math.min(72, Math.max(4, usable / cols))
}

/** Cell unit for the view (matches buildColumns). */
export function cellUnit(viewRange: GanttViewRange): GanttCellUnit {
  switch (viewRange) {
    case 'day':
      return 'hour'
    case 'fit':
    case 'week':
    case 'month':
      return 'day'
    case 'quarter':
      return 'week'
    case 'year':
      return 'month'
  }
}

/** Nominal milliseconds for one full cell (ratios / min-width math only). */
export function cellDurationMs(viewRange: GanttViewRange): number {
  switch (viewRange) {
    case 'day':
      return MS_HOUR
    case 'fit':
    case 'week':
    case 'month':
      return MS_DAY
    case 'quarter':
      return MS_WEEK
    case 'year':
      return MS_MONTH_AVG
  }
}

/** Nominal snap quantum in milliseconds. */
export function snapDurationMs(viewRange: GanttViewRange): number {
  switch (viewRange) {
    case 'day':
      return 15 * MS_MINUTE
    case 'week':
      return MS_HOUR
    case 'fit':
    case 'month':
    case 'quarter':
    case 'year':
      return MS_DAY
  }
}

/** Snap step as a fraction of one cell (for pixel-grid snap). */
export function snapFraction(viewRange: GanttViewRange): number {
  return snapDurationMs(viewRange) / cellDurationMs(viewRange)
}

/** Approximate pixels per millisecond (nominal). */
export function pxPerMs(cellWidth: number, viewRange: GanttViewRange): number {
  return cellWidth / cellDurationMs(viewRange)
}

/** Wall-clock ms since local midnight. */
function timeOfDayMs(ms: number): number {
  const d = new Date(ms)
  return d.getHours() * MS_HOUR + d.getMinutes() * MS_MINUTE + d.getSeconds() * 1000 + d.getMilliseconds()
}

/** Fractional local calendar days between two instants (DST-safe). */
export function diffCalendarDays(fromMs: number, toMs: number): number {
  const a = startOfDay(new Date(fromMs))
  const b = startOfDay(new Date(toMs))
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  const whole = (utcB - utcA) / MS_DAY
  const fromFrac = timeOfDayMs(fromMs) / MS_DAY
  const toFrac = timeOfDayMs(toMs) / MS_DAY
  return whole + (toFrac - fromFrac)
}

/** Add fractional local calendar days (DST-safe for whole-day steps). */
export function addCalendarDays(fromMs: number, days: number): number {
  const whole = days >= 0 ? Math.floor(days) : Math.ceil(days)
  const frac = days - whole
  const d = new Date(fromMs)
  d.setDate(d.getDate() + whole)
  if (frac === 0) return d.getTime()
  return d.getTime() + frac * MS_DAY
}

function monthPosition(ms: number): number {
  const d = new Date(ms)
  const totalDays = daysInMonth(d.getFullYear(), d.getMonth())
  const dayOffset = d.getDate() - 1 + timeOfDayMs(ms) / MS_DAY
  return d.getFullYear() * 12 + d.getMonth() + dayOffset / totalDays
}

function diffCalendarMonths(fromMs: number, toMs: number): number {
  return monthPosition(toMs) - monthPosition(fromMs)
}

function addCalendarMonths(fromMs: number, months: number): number {
  const targetPos = monthPosition(fromMs) + months
  const wholeMonths = Math.floor(targetPos)
  const frac = targetPos - wholeMonths
  const year = Math.floor(wholeMonths / 12)
  const month = ((wholeMonths % 12) + 12) % 12
  const dim = daysInMonth(year, month)
  const dayFloat = frac * dim
  const day = Math.floor(dayFloat) + 1
  const msInDay = (dayFloat - Math.floor(dayFloat)) * MS_DAY
  return new Date(year, month, day, 0, 0, 0, 0).getTime() + msInDay
}

/** Fractional cell units from `fromMs` to `toMs` for the view's cell unit. */
export function diffCellUnits(fromMs: number, toMs: number, viewRange: GanttViewRange): number {
  switch (cellUnit(viewRange)) {
    case 'hour':
      return (toMs - fromMs) / MS_HOUR
    case 'day':
      return diffCalendarDays(fromMs, toMs)
    case 'week':
      return diffCalendarDays(fromMs, toMs) / 7
    case 'month':
      return diffCalendarMonths(fromMs, toMs)
  }
}

/** Add fractional cell units to an instant. */
export function addCellUnits(fromMs: number, units: number, viewRange: GanttViewRange): number {
  switch (cellUnit(viewRange)) {
    case 'hour':
      return fromMs + units * MS_HOUR
    case 'day':
      return addCalendarDays(fromMs, units)
    case 'week':
      return addCalendarDays(fromMs, units * 7)
    case 'month':
      return addCalendarMonths(fromMs, units)
  }
}

/** Snap an instant to the view's snap quantum (unit boundaries). */
export function snapToUnit(
  ms: number,
  viewRange: GanttViewRange,
  method: 'round' | 'floor' | 'ceil' = 'round',
): number {
  if (!Number.isFinite(ms)) return ms
  switch (viewRange) {
    case 'day': {
      const snap = 15 * MS_MINUTE
      if (method === 'floor') return Math.floor(ms / snap) * snap
      if (method === 'ceil') return Math.ceil(ms / snap) * snap
      return Math.round(ms / snap) * snap
    }
    case 'week': {
      const d = new Date(ms)
      const dayStart = startOfDay(d).getTime()
      const hours = (ms - dayStart) / MS_HOUR
      const snappedHours =
        method === 'floor' ? Math.floor(hours) : method === 'ceil' ? Math.ceil(hours) : Math.round(hours)
      const out = startOfDay(d)
      out.setHours(snappedHours, 0, 0, 0)
      return out.getTime()
    }
    case 'fit':
    case 'month':
    case 'quarter':
    case 'year': {
      const dayStart = startOfDay(new Date(ms)).getTime()
      if (method === 'floor') return dayStart
      if (method === 'ceil') return ms === dayStart ? dayStart : addDays(new Date(dayStart), 1).getTime()
      const noon = dayStart + MS_DAY / 2
      return ms < noon ? dayStart : addDays(new Date(dayStart), 1).getTime()
    }
  }
}

/** Snap pixel offset to the nearest snap quantum (origin-aligned grid). */
export function snapPx(px: number, cellWidth: number, viewRange: GanttViewRange): number {
  const snap = cellWidth * snapFraction(viewRange)
  if (snap <= 0) return px
  return Math.round(px / snap) * snap
}

export interface BuildColumnsOptions {
  /** Anchor "today" for relative windows. Default: now. */
  readonly anchor?: Date
  /** Explicit "now" instant for deterministic today highlighting. Default: anchor or new Date(). */
  readonly now?: Date
  /** Optional minimum column count. */
  readonly count?: number
  /** Inclusive lower bound columns must cover. */
  readonly coverStartMs?: number
  /** Upper bound columns must cover. */
  readonly coverEndMs?: number
  /** Extra cells before `coverStartMs` and after `coverEndMs`. */
  readonly paddingCells?: number
}

/** Accessors needed to derive a timeline extent from items. */
export interface GanttExtentAccessors<T> {
  readonly getStart: (item: T) => GanttTimeValue
  readonly getEnd: (item: T) => GanttTimeValue
}

/** Min start / max end across items via accessors. Returns null when no finite values exist. */
export function itemExtentMs<T>(
  items: readonly T[],
  accessors: GanttExtentAccessors<T>,
): { readonly startMs: number; readonly endMs: number } | null {
  let startMs = Infinity
  let endMs = -Infinity
  for (const item of items) {
    const s = toMs(accessors.getStart(item))
    const e = toMs(accessors.getEnd(item))
    if (Number.isFinite(s)) startMs = Math.min(startMs, s)
    if (Number.isFinite(e)) endMs = Math.max(endMs, e)
  }
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null
  if (endMs < startMs) return { startMs, endMs: startMs }
  return { startMs, endMs }
}

function floorToCellStart(ms: number, viewRange: GanttViewRange): Date {
  const d = new Date(ms)
  switch (cellUnit(viewRange)) {
    case 'hour': {
      const out = new Date(d)
      out.setMinutes(0, 0, 0)
      return out
    }
    case 'day':
      return startOfDay(d)
    case 'week':
      return startOfWeek(d)
    case 'month':
      return startOfMonth(d)
  }
}

function addCells(date: Date, cells: number, viewRange: GanttViewRange): Date {
  switch (cellUnit(viewRange)) {
    case 'hour':
      return addHours(date, cells)
    case 'day':
      return addDays(date, cells)
    case 'week':
      return addDays(date, cells * 7)
    case 'month':
      return addMonths(startOfMonth(date), cells)
  }
}

function ceilToCellEndExclusive(ms: number, viewRange: GanttViewRange): Date {
  const floored = floorToCellStart(ms, viewRange)
  if (floored.getTime() === ms) return floored
  return addCells(floored, 1, viewRange)
}

function defaultColumnWindow(viewRange: GanttViewRange, anchor: Date): { readonly start: Date; readonly end: Date } {
  switch (viewRange) {
    case 'fit':
      return { start: addDays(anchor, -7), end: addDays(anchor, 31) }
    case 'day': {
      const start = startOfDay(anchor)
      return { start, end: addHours(start, 24) }
    }
    case 'week':
      return { start: addDays(anchor, -7), end: addDays(anchor, 22) }
    case 'month':
      return { start: addDays(anchor, -14), end: addDays(anchor, 61) }
    case 'quarter': {
      const week0 = startOfWeek(anchor)
      return { start: addDays(week0, -14), end: addDays(week0, 98) }
    }
    case 'year': {
      const month0 = startOfMonth(anchor)
      return { start: addMonths(month0, -1), end: addMonths(month0, 13) }
    }
  }
}

function expandWindowForCover(
  window: { readonly start: Date; readonly end: Date },
  viewRange: GanttViewRange,
  coverStartMs?: number,
  coverEndMs?: number,
  paddingCells?: number,
): { readonly start: Date; readonly end: Date } {
  const hasStart = coverStartMs !== undefined && Number.isFinite(coverStartMs)
  const hasEnd = coverEndMs !== undefined && Number.isFinite(coverEndMs)
  if (!hasStart && !hasEnd) return window

  // Fit mode focuses tightly on the actual items instead of stretching out to today.
  if (viewRange === 'fit' && hasStart && hasEnd) {
    const startPad = paddingCells ?? 3
    const endPad = paddingCells !== undefined ? paddingCells : 7
    const start = addCells(floorToCellStart(coverStartMs, 'fit'), -startPad, 'fit')
    let end = addCells(ceilToCellEndExclusive(coverEndMs, 'fit'), endPad, 'fit')
    if (end.getTime() <= start.getTime()) end = addCells(start, 1, 'fit')
    return { start, end }
  }

  const pad = paddingCells ?? 1
  let { start, end } = window

  if (hasStart) {
    let coverStart = floorToCellStart(coverStartMs, viewRange)
    if (pad !== 0) coverStart = addCells(coverStart, -pad, viewRange)
    if (coverStart.getTime() < start.getTime()) start = coverStart
  }

  if (hasEnd) {
    let coverEnd = ceilToCellEndExclusive(coverEndMs, viewRange)
    if (pad !== 0) coverEnd = addCells(coverEnd, pad, viewRange)
    if (coverEnd.getTime() > end.getTime()) end = coverEnd
  }

  if (end.getTime() <= start.getTime()) {
    end = addCells(start, 1, viewRange)
  }
  return { start, end }
}

const MAX_COLUMNS = 50_000

/**
 * Build header / grid columns for all 6 view ranges (`fit`, `day`, `week`, `month`, `quarter`, `year`).
 */
export function buildColumns(viewRange: GanttViewRange, options: BuildColumnsOptions = {}): GanttColumn[] {
  const anchor = startOfDay(options.anchor ?? new Date())
  const now = options.now ?? new Date()
  let window = defaultColumnWindow(viewRange, anchor)
  window = expandWindowForCover(window, viewRange, options.coverStartMs, options.coverEndMs, options.paddingCells)

  if (options.count !== undefined && options.count > 0) {
    const countEnd = addCells(window.start, options.count, viewRange)
    if (countEnd.getTime() > window.end.getTime()) {
      window = { start: window.start, end: countEnd }
    }
  }

  const unit = cellUnit(viewRange)
  const columns: GanttColumn[] = []
  let cursor = window.start
  const endMs = window.end.getTime()
  const todayStartMs = startOfDay(now).getTime()

  while (cursor.getTime() < endMs && columns.length < MAX_COLUMNS) {
    let colEnd: Date
    switch (unit) {
      case 'hour': {
        colEnd = addHours(cursor, 1)
        const prev = columns[columns.length - 1]
        const prevDayKey = prev ? toLocalIsoDate(prev.start) : null
        const curDayKey = toLocalIsoDate(cursor)
        columns.push({
          start: cursor,
          end: colEnd,
          label: formatHourLabel(cursor),
          subLabel: cursor.getHours() === 0 ? formatDayLabel(cursor) : undefined,
          parentLabel: curDayKey !== prevDayKey ? formatDayLabel(cursor) : undefined,
          isToday: now >= cursor && now < colEnd,
        })
        break
      }
      case 'day': {
        colEnd = addDays(cursor, 1)
        const dayView: 'week' | 'month' | 'fit' = viewRange === 'week' || viewRange === 'fit' ? viewRange : 'month'
        const groupKey = dayParentGroupKey(cursor, dayView)
        const prev = columns[columns.length - 1]
        const prevKey = prev ? dayParentGroupKey(prev.start, dayView) : null
        const parentLabel = groupKey !== prevKey ? formatDayParentLabel(cursor, dayView) : undefined
        const dow = cursor.getDay()
        columns.push({
          start: cursor,
          end: colEnd,
          label: dayView === 'week' ? formatWeekDayLabel(cursor) : formatMonthDayLabel(cursor),
          parentLabel,
          isToday: todayStartMs === cursor.getTime(),
          isWeekend: dow === 0 || dow === 6,
        })
        break
      }
      case 'week': {
        colEnd = addDays(cursor, 7)
        const q = Math.floor(cursor.getMonth() / 3) + 1
        const qKey = `${String(cursor.getFullYear())}-Q${String(q)}`
        const prev = columns[columns.length - 1]
        const prevQKey = prev
          ? `${String(prev.start.getFullYear())}-Q${String(Math.floor(prev.start.getMonth() / 3) + 1)}`
          : null
        columns.push({
          start: cursor,
          end: colEnd,
          label: `${formatDayLabel(cursor)} – ${formatDayLabel(addDays(cursor, 6))}`,
          parentLabel: qKey !== prevQKey ? `Q${String(q)} ${String(cursor.getFullYear())}` : undefined,
          isToday: now >= cursor && now < colEnd,
        })
        break
      }
      case 'month': {
        colEnd = addMonths(startOfMonth(cursor), 1)
        const yKey = String(cursor.getFullYear())
        const prev = columns[columns.length - 1]
        const prevYKey = prev ? String(prev.start.getFullYear()) : null
        columns.push({
          start: cursor,
          end: colEnd,
          label: MONTH_SHORT[cursor.getMonth()] ?? '',
          parentLabel: yKey !== prevYKey ? yKey : undefined,
          isToday: now >= cursor && now < colEnd,
        })
        break
      }
    }
    cursor = colEnd
  }

  return columns
}

/** Convert absolute time to pixel offset from range start (unit-aware). */
export function timeToPx(timeMs: number, rangeStartMs: number, cellWidth: number, viewRange: GanttViewRange): number {
  return diffCellUnits(rangeStartMs, timeMs, viewRange) * cellWidth
}

/** Convert pixel offset to absolute time (unit-aware). */
export function pxToTime(px: number, rangeStartMs: number, cellWidth: number, viewRange: GanttViewRange): number {
  if (cellWidth <= 0) return rangeStartMs
  return addCellUnits(rangeStartMs, px / cellWidth, viewRange)
}

/** Layout a bar from start/end times within a timeline range. */
export function layoutBar(
  start: GanttTimeValue,
  end: GanttTimeValue,
  rangeStartMs: number,
  cellWidth: number,
  viewRange: GanttViewRange,
): GanttBarLayout {
  const startMs = toMs(start)
  const endMs = toMs(end)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return {
      left: 0,
      width: cellWidth,
      startMs: rangeStartMs,
      endMs: addCellUnits(rangeStartMs, 1, viewRange),
    }
  }
  const rawLeft = timeToPx(startMs, rangeStartMs, cellWidth, viewRange)
  const rawRight = timeToPx(endMs, rangeStartMs, cellWidth, viewRange)
  const left = Math.max(0, rawLeft)
  const right = Math.max(left, rawRight)
  const minWidth = Math.max(12, cellWidth * snapFraction(viewRange))
  return {
    left,
    width: Math.max(minWidth, right - left),
    startMs,
    endMs,
  }
}

/** Pixel position of "now" on the timeline. */
export function nowLinePx(nowMs: number, rangeStartMs: number, cellWidth: number, viewRange: GanttViewRange): number {
  return timeToPx(nowMs, rangeStartMs, cellWidth, viewRange)
}

export interface ApplyDragResult {
  readonly left: number
  readonly width: number
  readonly start: Date
  readonly end: Date
}

/** Apply a pointer delta to a drag session with snap + clamps. */
export function applyDragDelta(
  session: Pick<GanttDragSession, 'type' | 'startLeft' | 'startWidth' | 'originalDurationMs' | 'originalDurationCells'>,
  dx: number,
  cellWidth: number,
  viewRange: GanttViewRange,
  timelineWidthPx: number,
  rangeStartMs: number,
): ApplyDragResult {
  const snap = cellWidth * snapFraction(viewRange)
  let left = session.startLeft
  let width = session.startWidth

  switch (session.type) {
    case 'move': {
      left = snapPx(session.startLeft + dx, cellWidth, viewRange)
      left = Math.max(0, Math.min(left, Math.max(0, timelineWidthPx - session.startWidth)))
      width = session.startWidth
      break
    }
    case 'resize-start': {
      const maxLeft = session.startLeft + session.startWidth - snap
      left = snapPx(session.startLeft + dx, cellWidth, viewRange)
      left = Math.max(0, Math.min(left, maxLeft))
      width = session.startWidth + (session.startLeft - left)
      break
    }
    case 'resize-end': {
      const rawRight = session.startLeft + session.startWidth + dx
      const right = snapPx(rawRight, cellWidth, viewRange)
      const clampedRight = Math.max(session.startLeft + snap, Math.min(right, timelineWidthPx))
      width = clampedRight - session.startLeft
      break
    }
  }

  const { start, end } = datesFromLayout(left, width, rangeStartMs, cellWidth, viewRange, {
    type: session.type,
    preserveDurationCells: session.type === 'move' ? session.originalDurationCells : undefined,
    preserveDurationMs: session.type === 'move' ? session.originalDurationMs : undefined,
  })

  return { left, width, start, end }
}

/** Resolve committed dates from a bar layout, preserving duration in cell units on move. */
export function datesFromLayout(
  left: number,
  width: number,
  rangeStartMs: number,
  cellWidth: number,
  viewRange: GanttViewRange,
  options: {
    readonly preserveDurationMs?: number
    readonly preserveDurationCells?: number
    readonly type?: GanttDragType
  } = {},
): { readonly start: Date; readonly end: Date } {
  const startMs = snapToUnit(pxToTime(left, rangeStartMs, cellWidth, viewRange), viewRange)
  let endMs: number

  if (options.type === 'move' && options.preserveDurationCells !== undefined) {
    endMs = snapToUnit(addCellUnits(startMs, options.preserveDurationCells, viewRange), viewRange)
  } else if (options.type === 'move' && options.preserveDurationMs !== undefined) {
    const cells = diffCellUnits(startMs, startMs + options.preserveDurationMs, viewRange)
    endMs = snapToUnit(addCellUnits(startMs, cells, viewRange), viewRange)
  } else {
    endMs = snapToUnit(pxToTime(left + width, rangeStartMs, cellWidth, viewRange), viewRange)
  }

  const minSpan = snapDurationMs(viewRange)
  if (!(endMs > startMs)) {
    endMs = addCellUnits(startMs, snapFraction(viewRange), viewRange)
    if (!(endMs > startMs)) endMs = startMs + minSpan
  }

  return { start: new Date(startMs), end: new Date(endMs) }
}

/** Visible row index window for vertical virtualization. */
export interface GanttRowWindow {
  readonly startIndex: number
  readonly endIndex: number
  readonly offsetPx: number
}

/** Compute the vertical row window from scrollTop + viewport height. */
export function rowWindow(
  scrollTop: number,
  viewportHeight: number,
  rowCount: number,
  rowHeight = 40,
  overscan = 8,
): GanttRowWindow {
  if (rowCount <= 0 || rowHeight <= 0) {
    return { startIndex: 0, endIndex: 0, offsetPx: 0 }
  }
  const viewH = Math.max(0, viewportHeight)
  const startIndex = Math.max(0, Math.floor(Math.max(0, scrollTop) / rowHeight) - overscan)
  const endIndex = Math.min(rowCount, Math.ceil((Math.max(0, scrollTop) + viewH) / rowHeight) + overscan)
  return {
    startIndex,
    endIndex,
    offsetPx: startIndex * rowHeight,
  }
}

/** Whether the user prefers reduced motion (SSR-safe). */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** Default extra columns mounted beyond the visible horizontal viewport. */
export const GANTT_COLUMN_OVERSCAN = 8

/** Visible column index window for horizontal virtualization. */
export interface GanttColumnWindow {
  readonly startIndex: number
  readonly endIndex: number
  readonly offsetPx: number
}

/** Compute which columns intersect the horizontal viewport (+ overscan). */
export function columnWindow(
  scrollLeft: number,
  viewportWidth: number,
  cellWidth: number,
  columnCount: number,
  overscan = GANTT_COLUMN_OVERSCAN,
): GanttColumnWindow {
  if (columnCount <= 0 || cellWidth <= 0) {
    return { startIndex: 0, endIndex: 0, offsetPx: 0 }
  }
  const viewW = viewportWidth > 0 && Number.isFinite(viewportWidth) ? viewportWidth : cellWidth * 24
  const maxScroll = Math.max(0, columnCount * cellWidth - viewW)
  const left = Number.isFinite(scrollLeft) ? Math.min(maxScroll, Math.max(0, scrollLeft)) : 0
  const startIndex = Math.max(0, Math.floor(left / cellWidth) - overscan)
  const endIndex = Math.min(columnCount, Math.ceil((left + viewW) / cellWidth) + overscan)
  return {
    startIndex,
    endIndex,
    offsetPx: startIndex * cellWidth,
  }
}

/** Parent-band segment with absolute left for virtualized header rendering. */
export interface GanttParentBand {
  readonly label: string
  readonly left: number
  width: number
  readonly key: string
}

/** Collapse consecutive cells into spanning parent-band segments. */
export function parentBandsFromColumns(columns: readonly GanttColumn[], cellWidth: number): GanttParentBand[] {
  const bands: GanttParentBand[] = []
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i]
    if (!col) continue
    if (col.parentLabel) {
      bands.push({
        label: col.parentLabel,
        left: i * cellWidth,
        width: cellWidth,
        key: `parent-${String(col.start.getTime())}-${String(i)}`,
      })
    } else {
      const last = bands[bands.length - 1]
      if (last) last.width += cellWidth
    }
  }
  return bands
}

/** Parent bands that intersect a horizontal column window. */
export function parentBandsInWindow(
  bands: readonly GanttParentBand[],
  offsetPx: number,
  windowWidthPx: number,
): GanttParentBand[] {
  if (bands.length === 0 || windowWidthPx <= 0) return []
  const right = offsetPx + windowWidthPx
  return bands.filter((band) => band.left < right && band.left + band.width > offsetPx)
}

/** Total timeline width for a column set. */
export function timelineWidth(columnCount: number, cellWidth: number): number {
  return columnCount * cellWidth
}

/** Derive range start/end ms from columns. */
export function rangeFromColumns(columns: readonly GanttColumn[]): {
  readonly startMs: number
  readonly endMs: number
} {
  const first = columns[0]
  const last = columns[columns.length - 1]
  if (!first || !last) {
    const now = Date.now()
    return { startMs: now, endMs: now + MS_DAY }
  }
  return {
    startMs: first.start.getTime(),
    endMs: last.end.getTime(),
  }
}

/** Compact datetime label for bar hover / drag ends. */
export function formatGanttDateTime(ms: number, viewRange: GanttViewRange): string {
  if (!Number.isFinite(ms)) return ''
  const d = new Date(ms)
  const month = MONTH_SHORT[d.getMonth()] ?? ''
  const day = String(d.getDate()).padStart(2, '0')
  if (viewRange === 'day') {
    const h = d.getHours()
    const m = String(d.getMinutes()).padStart(2, '0')
    const suffix = h >= 12 ? 'PM' : 'AM'
    const h12 = h % 12 || 12
    return `${month} ${day} ${String(h12)}:${m}${suffix}`
  }
  if (viewRange === 'year') {
    return `${month} ${day}, ${String(d.getFullYear())}`
  }
  return `${month} ${day}`
}

/** Apply a live drag session onto a committed bar layout. */
export function applyLiveDragLayout(
  layout: GanttBarLayout,
  itemId: string,
  drag: GanttDragSession | null,
  rangeStartMs: number,
  cellWidth: number,
  viewRange: GanttViewRange,
): GanttBarLayout {
  if (!drag || drag.itemId !== itemId) return layout
  const { start, end } = datesFromLayout(drag.left, drag.width, rangeStartMs, cellWidth, viewRange, {
    type: drag.type,
    preserveDurationCells: drag.type === 'move' ? drag.originalDurationCells : undefined,
    preserveDurationMs: drag.type === 'move' ? drag.originalDurationMs : undefined,
  })
  return {
    left: drag.left,
    width: drag.width,
    startMs: start.getTime(),
    endMs: end.getTime(),
  }
}

/** Default create-strip range: one cell duration centered on a timeline pixel. */
export function createRangeFromPointer(
  pointerPx: number,
  rangeStartMs: number,
  cellWidth: number,
  viewRange: GanttViewRange,
): { readonly start: Date; readonly end: Date; readonly left: number; readonly width: number } {
  const centerMs = pxToTime(pointerPx, rangeStartMs, cellWidth, viewRange)
  let startMs = addCellUnits(centerMs, -0.5, viewRange)
  startMs = snapToUnit(startMs, viewRange)
  const endMs = addCellUnits(startMs, 1, viewRange)
  const left = timeToPx(startMs, rangeStartMs, cellWidth, viewRange)
  const width = Math.max(
    cellWidth * snapFraction(viewRange),
    timeToPx(endMs, rangeStartMs, cellWidth, viewRange) - left,
  )
  return { start: new Date(startMs), end: new Date(endMs), left, width }
}

/** Convert a viewport clientX/clientY into timeline content coordinates. */
export function clientToTimelinePoint(
  clientX: number,
  clientY: number,
  scroller: HTMLElement,
  railWidthPx: number,
): { readonly x: number; readonly y: number } {
  const rect = scroller.getBoundingClientRect()
  return {
    x: clientX - rect.left - railWidthPx + scroller.scrollLeft,
    y: clientY - rect.top + scroller.scrollTop,
  }
}

/** Edge band (px) that triggers autoscroll while dragging. */
export const GANTT_EDGE_SCROLL_THRESHOLD = 50

/** Pixels to shift the scroller per autoscroll tick. */
export const GANTT_EDGE_SCROLL_SPEED = 15

export interface AutoScrollNearEdgesOptions {
  readonly edgeThreshold?: number
  readonly scrollSpeed?: number
  readonly horizontal?: boolean
  readonly vertical?: boolean
}

export interface AutoScrollNearEdgesResult {
  readonly scrolledX: number
  readonly scrolledY: number
}

/** Whether the pointer sits inside the scroller's edge autoscroll bands. */
export function isNearScrollerEdge(
  scroller: HTMLElement,
  clientX: number,
  clientY: number,
  edgeThreshold = GANTT_EDGE_SCROLL_THRESHOLD,
): boolean {
  const rect = scroller.getBoundingClientRect()
  return (
    clientX < rect.left + edgeThreshold ||
    clientX > rect.right - edgeThreshold ||
    clientY < rect.top + edgeThreshold ||
    clientY > rect.bottom - edgeThreshold
  )
}

/** Scroll a Gantt scroller when the pointer nears its edges. */
export function autoScrollNearEdges(
  scroller: HTMLElement,
  clientX: number,
  clientY: number,
  options: AutoScrollNearEdgesOptions = {},
): AutoScrollNearEdgesResult {
  const edgeThreshold = options.edgeThreshold ?? GANTT_EDGE_SCROLL_THRESHOLD
  const scrollSpeed = options.scrollSpeed ?? GANTT_EDGE_SCROLL_SPEED
  const horizontal = options.horizontal ?? true
  const vertical = options.vertical ?? true
  const rect = scroller.getBoundingClientRect()

  let scrolledX = 0
  let scrolledY = 0

  if (vertical) {
    if (clientY < rect.top + edgeThreshold) {
      const before = scroller.scrollTop
      scroller.scrollTop = Math.max(0, before - scrollSpeed)
      scrolledY = scroller.scrollTop - before
    } else if (clientY > rect.bottom - edgeThreshold) {
      const before = scroller.scrollTop
      scroller.scrollTop = before + scrollSpeed
      scrolledY = scroller.scrollTop - before
    }
  }

  if (horizontal) {
    if (clientX < rect.left + edgeThreshold) {
      const before = scroller.scrollLeft
      scroller.scrollLeft = Math.max(0, before - scrollSpeed)
      scrolledX = scroller.scrollLeft - before
    } else if (clientX > rect.right - edgeThreshold) {
      const before = scroller.scrollLeft
      scroller.scrollLeft = before + scrollSpeed
      scrolledX = scroller.scrollLeft - before
    }
  }

  return { scrolledX, scrolledY }
}

/** Shift a date off Saturday/Sunday to the next weekday (or previous Friday when moving backward). */
function skipWeekend(ms: number, direction: 1 | -1): number {
  const d = new Date(ms)
  const dow = d.getDay()
  if (dow === 6) return addCalendarDays(ms, direction >= 0 ? 2 : -1)
  if (dow === 0) return addCalendarDays(ms, direction >= 0 ? 1 : -2)
  return ms
}

/**
 * Cascade date shifts to downstream dependent rows when a predecessor moves or resizes.
 * - `'none'`: returns no shifts.
 * - `'shift_overlap'`: pushes successors forward only when they would overlap the predecessor's end.
 * - `'maintain_gap'`: shifts successors by the exact calendar delta of their predecessor's end.
 * Cycle-safe: never loops indefinitely on circular dependencies.
 */
export function shiftDependentRows(
  rows: readonly ShiftRowSpan[],
  movedId: string,
  prevStartMs: number,
  prevEndMs: number,
  nextStartMs: number,
  nextEndMs: number,
  options: ShiftDependentOptions,
): ShiftResult[] {
  if (options.mode === 'none') return []
  const avoidWeekends = options.avoidWeekends === true
  const spans = new Map<string, { startMs: number; endMs: number }>()
  const successors = new Map<string, string[]>()

  for (const row of rows) {
    spans.set(row.id, { startMs: row.startMs, endMs: row.endMs })
    for (const pred of row.dependsOn) {
      if (pred === row.id) continue
      const list = successors.get(pred)
      if (list) list.push(row.id)
      else successors.set(pred, [row.id])
    }
  }

  if (!spans.has(movedId)) return []
  spans.set(movedId, { startMs: nextStartMs, endMs: nextEndMs })

  interface QueueEntry {
    readonly predId: string
    readonly oldEndMs: number
    readonly newEndMs: number
  }

  const queue: QueueEntry[] = [{ predId: movedId, oldEndMs: prevEndMs, newEndMs: nextEndMs }]
  const visited = new Set<string>([movedId])
  const changed = new Map<string, ShiftResult>()

  // Note: prevStartMs is kept in the signature for future start-to-start modes.
  void prevStartMs

  while (queue.length > 0) {
    const current = queue.shift()
    if (!current) break
    const deps = successors.get(current.predId) ?? []
    for (const succId of deps) {
      if (visited.has(succId)) continue
      const succ = spans.get(succId)
      if (!succ) continue
      const durationDays = Math.max(0, diffCalendarDays(succ.startMs, succ.endMs))
      let nextStart = succ.startMs

      if (options.mode === 'shift_overlap') {
        if (succ.startMs < current.newEndMs) {
          nextStart = current.newEndMs
          if (avoidWeekends) nextStart = skipWeekend(nextStart, 1)
        }
      } else {
        const deltaDays = diffCalendarDays(current.oldEndMs, current.newEndMs)
        if (deltaDays !== 0) {
          nextStart = addCalendarDays(succ.startMs, deltaDays)
          if (avoidWeekends) nextStart = skipWeekend(nextStart, deltaDays >= 0 ? 1 : -1)
        }
      }

      if (nextStart !== succ.startMs) {
        const nextEnd = addCalendarDays(nextStart, durationDays)
        const prevSuccEnd = succ.endMs
        spans.set(succId, { startMs: nextStart, endMs: nextEnd })
        changed.set(succId, { id: succId, startMs: nextStart, endMs: nextEnd })
        visited.add(succId)
        queue.push({ predId: succId, oldEndMs: prevSuccEnd, newEndMs: nextEnd })
      }
    }
  }

  return [...changed.values()]
}
