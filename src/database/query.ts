import { valueToText } from './schema'
import {
  LOCAL_AUTHOR,
  MAX_FILTER_DEPTH,
  type Calculation,
  type DatabaseSchema,
  type DateValue,
  type FilterCondition,
  type FilterNode,
  type GroupRule,
  type PersonValue,
  type Property,
  type PropertyConfigs,
  type PropertyType,
  type PropertyValue,
  type SortRule,
  type StoredRow,
  type VerificationValue,
  type View,
} from './types'

export interface QueryContext {
  /** The current time, injected so results are reproducible. */
  readonly now: number
  /**
   * IANA zone the reader is in, used to decide which calendar day "today" is for relative date filters.
   * Omit for UTC.
   */
  readonly timeZone?: string
}

/** UTC-midnight milliseconds of the calendar date `now` falls on in `timeZone`. */
export function dayAnchor(now: number, timeZone?: string): number {
  if (!timeZone || timeZone === 'UTC') return dayStart(now)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const read = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? '0')
  return Date.UTC(read('year'), read('month') - 1, read('day'))
}

// ---- cells ------------------------------------------------------------------------------------------------

/** The value a row shows for a property. Created/last edited time and author come from the row itself. */
export function cellValue(property: Property, row: StoredRow, fallbackActor?: PersonValue): PropertyValue | undefined {
  if (property.type === 'created_time')
    return (Number.isFinite(row.createdAt) ? new Date(row.createdAt).toISOString() : '') as unknown as PropertyValue
  if (property.type === 'last_edited_time')
    return (Number.isFinite(row.updatedAt) ? new Date(row.updatedAt).toISOString() : '') as unknown as PropertyValue
  if (property.type === 'created_by') {
    const actor = row.createdBy ?? fallbackActor ?? { id: 'local-author', name: LOCAL_AUTHOR }
    return [actor] as unknown as PropertyValue
  }
  if (property.type === 'last_edited_by') {
    const actor = row.lastEditedBy ?? row.createdBy ?? fallbackActor ?? { id: 'local-author', name: LOCAL_AUTHOR }
    return [actor] as unknown as PropertyValue
  }
  return row.values[property.id]
}

const peopleList = (value: unknown): readonly PersonValue[] => {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      if (typeof entry === 'string' && entry !== '') return [{ id: entry, name: entry }]
      if (entry && typeof entry === 'object') {
        const p = entry as { id?: unknown; name?: unknown }
        if (typeof p.id === 'string' && typeof p.name === 'string') return [{ id: p.id, name: p.name }]
      }
      return []
    })
  }
  if (typeof value === 'string' && value !== '') return [{ id: value, name: value }]
  return []
}

const DAY = 86_400_000
/** Milliseconds for an ISO date or date-time. A date-time without an offset counts as UTC. */
export function toMillis(iso: string): number {
  if (iso.length === 10) return Date.parse(`${iso}T00:00:00Z`)
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(iso) ? iso : `${iso}Z`)
}
const dayStart = (ms: number) => Math.floor(ms / DAY) * DAY

function dateRange(value: unknown, property: Property): { start: number; end: number } | null {
  if (property.type === 'created_time' || property.type === 'last_edited_time') {
    const ms = toMillis(String(value))
    return { start: ms, end: ms }
  }
  const d = value as DateValue | undefined
  if (!d) return null
  return { start: toMillis(d.start), end: toMillis(d.end ?? d.start) }
}

// ---- filters ----------------------------------------------------------------------------------------------

const TEXT_OPS = [
  'equals',
  'not_equals',
  'contains',
  'not_contains',
  'starts_with',
  'ends_with',
  'is_empty',
  'is_not_empty',
] as const
const NUMBER_OPS = ['equals', 'not_equals', 'gt', 'gte', 'lt', 'lte', 'is_empty', 'is_not_empty'] as const
const SELECT_OPS = ['equals', 'not_equals', 'is_empty', 'is_not_empty'] as const
const PERSON_OPS = ['equals', 'not_equals', 'contains', 'not_contains', 'is_empty', 'is_not_empty'] as const
const MULTI_OPS = ['contains', 'not_contains', 'is_empty', 'is_not_empty'] as const
const DATE_OPS = [
  'equals',
  'before',
  'after',
  'on_or_before',
  'on_or_after',
  'is_empty',
  'is_not_empty',
  'today',
  'tomorrow',
  'yesterday',
  'one_week_ago',
  'one_week_from_now',
  'one_month_ago',
  'one_month_from_now',
  'past_week',
  'this_week',
  'next_week',
  'past_month',
  'this_month',
  'next_month',
  'past_year',
  'this_year',
  'next_year',
] as const

/** Operators that compare against the clock rather than a value the user typed. */
export const RELATIVE_DATE_OPS: ReadonlySet<string> = new Set([
  'today',
  'tomorrow',
  'yesterday',
  'one_week_ago',
  'one_week_from_now',
  'one_month_ago',
  'one_month_from_now',
  'past_week',
  'this_week',
  'next_week',
  'past_month',
  'this_month',
  'next_month',
  'past_year',
  'this_year',
  'next_year',
])

/** Operators that need no value: emptiness and the relative date windows. */
export const NO_VALUE_OPS: ReadonlySet<string> = new Set(['is_empty', 'is_not_empty', ...RELATIVE_DATE_OPS])
const CHECK_OPS = ['equals'] as const
const EMPTY_OPS = ['is_empty', 'is_not_empty'] as const

/** The filter operators that make sense for a property type. */
export function filterOps(type: PropertyType): readonly string[] {
  switch (type) {
    case 'title':
    case 'text':
    case 'url':
    case 'email':
    case 'phone':
    case 'place':
      return TEXT_OPS
    case 'number':
    case 'unique_id':
      return NUMBER_OPS
    case 'person':
    case 'created_by':
    case 'last_edited_by':
      return PERSON_OPS
    case 'select':
      return SELECT_OPS
    case 'status':
      return [...SELECT_OPS, 'in_group', 'not_in_group']
    case 'multi_select':
      return MULTI_OPS
    case 'date':
    case 'created_time':
    case 'last_edited_time':
      return DATE_OPS
    case 'checkbox':
      return CHECK_OPS
    case 'files':
      return EMPTY_OPS
    // Computed and relation properties are turned into plain text, number or date columns before a view runs (see computed.ts).
    case 'formula':
    case 'relation':
    case 'rollup':
      return TEXT_OPS
    // A button holds no value; it can only be empty.
    case 'button':
      return EMPTY_OPS
    case 'verification':
      return SELECT_OPS
  }
}

export class QueryError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'QueryError'
    this.code = code
  }
}

const isGroup = (node: FilterNode): node is Extract<FilterNode, { and: unknown } | { or: unknown }> =>
  'and' in node || 'or' in node

/** Throws QueryError unless every condition names a real property, a valid operator and a value of the right kind. */
export function validateFilter(schema: DatabaseSchema, node: FilterNode, depth = 1): void {
  if (isGroup(node)) {
    if (depth > MAX_FILTER_DEPTH)
      throw new QueryError('too_deep', `Filters nest at most ${String(MAX_FILTER_DEPTH)} levels.`)
    const children = 'and' in node ? node.and : node.or
    if (!Array.isArray(children)) throw new QueryError('invalid_filter', 'A filter group is a list.')
    children.forEach((child) => validateFilter(schema, child, depth + 1))
    return
  }
  const property = schema.properties.find((p) => p.id === node.property)
  if (!property) throw new QueryError('unknown_property', `No property "${node.property}".`)
  if (!filterOps(property.type).includes(node.op))
    throw new QueryError('invalid_operator', `"${node.op}" cannot be used on a ${property.type} property.`)
  const needsValue = !NO_VALUE_OPS.has(node.op)
  if (!needsValue) return
  const v = node.value
  const ok =
    property.type === 'checkbox'
      ? typeof v === 'boolean'
      : property.type === 'number' || property.type === 'unique_id'
        ? typeof v === 'number' && Number.isFinite(v)
        : ['select', 'status'].includes(property.type) && !['in_group', 'not_in_group'].includes(node.op)
          ? typeof v === 'string' && (property.config as PropertyConfigs['select']).options.some((o) => o.id === v)
          : property.type === 'status'
            ? typeof v === 'string' && (property.config as PropertyConfigs['status']).groups.some((g) => g.id === v)
            : property.type === 'multi_select'
              ? typeof v === 'string' &&
                (property.config as PropertyConfigs['multi_select']).options.some((o) => o.id === v)
              : property.type === 'verification'
                ? v === 'verified' || v === 'unverified'
                : typeof v === 'string'
  if (!ok) throw new QueryError('invalid_value', `That value does not fit ${property.name}.`)
}

/** A place as one line of text, for filters and sorting. */
export const placeText = (v: { name: string; address?: string } | undefined): string =>
  v ? [v.name, v.address].filter(Boolean).join(', ') : ''

function matchCondition(property: Property, c: FilterCondition, row: StoredRow, ctx: QueryContext): boolean {
  const value = property.type === 'place' ? placeText(cellValue(property, row) as never) : cellValue(property, row)
  const v = c.value
  const empty = (): boolean => {
    switch (property.type) {
      case 'checkbox':
        return value !== true
      case 'multi_select':
      case 'files':
        return !value || (value as readonly unknown[]).length === 0
      case 'person':
      case 'created_by':
      case 'last_edited_by':
        return peopleList(value).length === 0
      case 'created_time':
      case 'last_edited_time':
        return false
      case 'title':
      case 'text':
      case 'url':
      case 'email':
      case 'phone':
      case 'place':
        return value === undefined || value === ''
      default:
        return value === undefined || value === null
    }
  }
  if (c.op === 'is_empty') return empty()
  if (c.op === 'is_not_empty') return !empty()
  switch (property.type) {
    case 'title':
    case 'text':
    case 'url':
    case 'email':
    case 'phone':
    case 'place': {
      const text = ((value as string | undefined) ?? '').toLowerCase()
      const needle = String(v ?? '').toLowerCase()
      switch (c.op) {
        case 'equals':
          return text === needle
        case 'not_equals':
          return text !== needle
        case 'contains':
          return text.includes(needle)
        case 'not_contains':
          return !text.includes(needle)
        case 'starts_with':
          return text.startsWith(needle)
        default:
          return text.endsWith(needle)
      }
    }
    case 'number':
    case 'unique_id': {
      const n = value as number | null | undefined
      if (n === undefined || n === null) return c.op === 'not_equals'
      const t = v as number
      switch (c.op) {
        case 'equals':
          return n === t
        case 'not_equals':
          return n !== t
        case 'gt':
          return n > t
        case 'gte':
          return n >= t
        case 'lt':
          return n < t
        default:
          return n <= t
      }
    }
    case 'select':
    case 'status': {
      const id = (value as string | null | undefined) ?? null
      if (c.op === 'equals') return id === v
      if (c.op === 'not_equals') return id !== v
      const group = (property.config as PropertyConfigs['status']).groups.find((g) => g.id === v)
      const inGroup = id !== null && !!group?.optionIds.includes(id)
      return c.op === 'in_group' ? inGroup : !inGroup
    }
    case 'multi_select': {
      const has = ((value as readonly string[] | undefined) ?? []).includes(String(v))
      return c.op === 'contains' ? has : !has
    }
    case 'person':
    case 'created_by':
    case 'last_edited_by': {
      const list = peopleList(value)
      const needle = String(v ?? '')
        .trim()
        .toLowerCase()
      if (c.op === 'equals' || c.op === 'not_equals') {
        const matched = list.some((p) => p.id.toLowerCase() === needle || p.name.toLowerCase() === needle)
        return c.op === 'equals' ? matched : !matched
      }
      if (c.op === 'contains' || c.op === 'not_contains') {
        const matched = list.some(
          (p) =>
            p.id.toLowerCase() === needle ||
            p.name.toLowerCase() === needle ||
            (needle !== '' && p.name.toLowerCase().includes(needle)),
        )
        return c.op === 'contains' ? matched : !matched
      }
      return false
    }
    case 'checkbox':
      return (value === true) === v
    case 'date':
    case 'created_time':
    case 'last_edited_time':
      return matchDate(dateRange(value, property), c, ctx)
    case 'verification': {
      const state = (value as VerificationValue | null | undefined)?.state ?? 'unverified'
      return c.op === 'equals' ? state === v : state !== v
    }
    default:
      return false
  }
}

/** The same day-of-month `by` months away, clamped to a shorter month. */
function addMonths(anchor: number, by: number): number {
  const d = new Date(anchor)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth() + by
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return Date.UTC(year, month, Math.min(d.getUTCDate(), daysInMonth))
}

function matchDate(range: { start: number; end: number } | null, c: FilterCondition, ctx: QueryContext): boolean {
  if (!range) return false
  const anchor = dayAnchor(ctx.now, ctx.timeZone)
  const window = (from: number, to: number) => range.end >= from && range.start <= to
  // A single calendar day, counted from today in the reader's zone.
  const day = (offset: number) => window(anchor + offset * DAY, anchor + offset * DAY + DAY - 1)
  // Weeks run Sunday to Saturday, as the calendar view does.
  const weekFrom = anchor - new Date(anchor).getUTCDay() * DAY
  const monthFrom = (by: number) => Date.UTC(new Date(anchor).getUTCFullYear(), new Date(anchor).getUTCMonth() + by, 1)
  const monthTo = (by: number) =>
    Date.UTC(new Date(anchor).getUTCFullYear(), new Date(anchor).getUTCMonth() + by + 1, 1) - 1
  const yearFrom = (by: number) => Date.UTC(new Date(anchor).getUTCFullYear() + by, 0, 1)
  const yearTo = (by: number) => Date.UTC(new Date(anchor).getUTCFullYear() + by + 1, 0, 1) - 1
  switch (c.op) {
    case 'today':
      return day(0)
    case 'tomorrow':
      return day(1)
    case 'yesterday':
      return day(-1)
    case 'one_week_ago':
      return day(-7)
    case 'one_week_from_now':
      return day(7)
    case 'one_month_ago': {
      const at = addMonths(anchor, -1)
      return window(at, at + DAY - 1)
    }
    case 'one_month_from_now': {
      const at = addMonths(anchor, 1)
      return window(at, at + DAY - 1)
    }
    case 'past_week':
      return window(weekFrom - 7 * DAY, weekFrom - 1)
    case 'this_week':
      return window(weekFrom, weekFrom + 7 * DAY - 1)
    case 'next_week':
      return window(weekFrom + 7 * DAY, weekFrom + 14 * DAY - 1)
    case 'past_month':
      return window(monthFrom(-1), monthTo(-1))
    case 'this_month':
      return window(monthFrom(0), monthTo(0))
    case 'next_month':
      return window(monthFrom(1), monthTo(1))
    case 'past_year':
      return window(yearFrom(-1), yearTo(-1))
    case 'this_year':
      return window(yearFrom(0), yearTo(0))
    case 'next_year':
      return window(yearFrom(1), yearTo(1))
  }
  const target = toMillis(String(c.value))
  const dateOnly = String(c.value).length === 10
  const lo = dateOnly ? dayStart(range.start) : range.start
  const hi = dateOnly ? dayStart(range.end) : range.end
  switch (c.op) {
    case 'equals':
      return lo <= target && target <= (dateOnly ? hi : range.end)
    case 'before':
      return lo < target
    case 'after':
      return hi > target
    case 'on_or_before':
      return lo <= target
    default:
      return hi >= target
  }
}

/** Whether a row passes a filter tree. `null` matches everything. */
export function matchesFilter(
  schema: DatabaseSchema,
  node: FilterNode | null,
  row: StoredRow,
  ctx: QueryContext,
): boolean {
  if (!node) return true
  if ('and' in node) return node.and.every((n) => matchesFilter(schema, n, row, ctx))
  if ('or' in node) return node.or.length === 0 || node.or.some((n) => matchesFilter(schema, n, row, ctx))
  const property = schema.properties.find((p) => p.id === node.property)
  return property ? matchCondition(property, node, row, ctx) : false
}

// ---- sort -------------------------------------------------------------------------------------------------

/** A value that orders naturally: select-like values by option order, others by their own order. Empty sorts last. */
function sortKey(property: Property, row: StoredRow): number | string | null {
  const value = cellValue(property, row)
  if (value === undefined || value === null) return null
  if (property.type === 'place') return placeText(value as never).toLowerCase() || null
  switch (property.type) {
    case 'number':
    case 'unique_id':
      return value as number
    case 'checkbox':
      return value === true ? 1 : 0
    case 'select':
    case 'status': {
      const i = (property.config as PropertyConfigs['select']).options.findIndex((o) => o.id === value)
      return i < 0 ? null : i
    }
    case 'multi_select': {
      const options = (property.config as PropertyConfigs['multi_select']).options
      const first = (value as readonly string[])[0]
      const i = options.findIndex((o) => o.id === first)
      return i < 0 ? null : i
    }
    case 'date':
      return toMillis((value as DateValue).start)
    case 'created_time':
    case 'last_edited_time':
      return toMillis(String(value))
    case 'files':
      return (value as readonly unknown[]).length === 0 ? null : (value as readonly unknown[]).length
    case 'person':
    case 'created_by':
    case 'last_edited_by': {
      const names = peopleList(value)
        .map((p) => p.name.trim())
        .filter(Boolean)
        .join(', ')
        .toLowerCase()
      return names === '' ? null : names
    }
    case 'verification': {
      const v = value as VerificationValue | null | undefined
      return v?.state === 'verified' ? 1 : 0
    }
    default:
      return String(value).toLowerCase() === '' ? null : String(value).toLowerCase()
  }
}

const compareKeys = (a: number | string | null, b: number | string | null): number => {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), 'en', { numeric: true })
}

/** Stable multi-key sort. Empty values go last in both directions. Ties keep creation order. */
export function sortRows(schema: DatabaseSchema, rows: readonly StoredRow[], sorts: readonly SortRule[]): StoredRow[] {
  const rules = sorts.flatMap((s) => {
    const property = schema.properties.find((p) => p.id === s.property)
    return property ? [{ property, sign: s.direction === 'desc' ? -1 : 1 }] : []
  })
  const keyed = rows.map((row) => ({ row, keys: rules.map((r) => sortKey(r.property, row)) }))
  keyed.sort((x, y) => {
    for (const [i, rule] of rules.entries()) {
      const a = x.keys[i] ?? null
      const b = y.keys[i] ?? null
      if (a === null || b === null) {
        if (a === b) continue
        return a === null ? 1 : -1
      }
      const c = compareKeys(a, b)
      if (c !== 0) return c * rule.sign
    }
    const rx = x.row.rank ?? x.row.seq
    const ry = y.row.rank ?? y.row.seq
    return rx === ry ? x.row.seq - y.row.seq : rx - ry
  })
  return keyed.map((k) => k.row)
}

// ---- group ------------------------------------------------------------------------------------------------

export interface RowGroup {
  /** Option id, status group id, date bucket or `""` for rows with no value. */
  readonly key: string
  readonly label: string
  readonly rows: StoredRow[]
}

const RELATIVE_BUCKETS = [
  ['overdue', 'Overdue'],
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['next_7_days', 'Next 7 days'],
  ['later', 'Later'],
] as const
const RELATIVE_BUCKET_LABEL: Readonly<Record<string, string>> = Object.fromEntries(RELATIVE_BUCKETS)

function groupKeys(property: Property, rule: GroupRule, row: StoredRow, ctx?: QueryContext): string[] {
  const value = cellValue(property, row)
  switch (property.type) {
    case 'select':
      return [typeof value === 'string' ? value : '']
    case 'status': {
      if (typeof value !== 'string') return ['']
      if (rule.statusBy === 'group') {
        const group = property.config.groups.find((g) => g.optionIds.includes(value))
        return [group?.id ?? '']
      }
      return [value]
    }
    case 'multi_select': {
      const list = (value as readonly string[] | undefined) ?? []
      return list.length ? [...list] : ['']
    }
    case 'person':
    case 'created_by':
    case 'last_edited_by': {
      const list = peopleList(value)
      return list.length ? list.map((p) => p.id) : ['']
    }
    case 'checkbox':
      return [value === true ? 'checked' : 'unchecked']
    case 'verification': {
      const v = value as VerificationValue | null | undefined
      return [v?.state === 'verified' ? 'verified' : 'unverified']
    }
    case 'date':
    case 'created_time':
    case 'last_edited_time': {
      const range = dateRange(value, property)
      if (!range) return ['']
      if (rule.by === 'relative') {
        const anchor = dayAnchor(ctx?.now ?? Date.now(), ctx?.timeZone)
        const startDay = dayStart(range.start)
        const diffDays = Math.round((startDay - anchor) / DAY)
        if (diffDays < 0) return ['overdue']
        if (diffDays === 0) return ['today']
        if (diffDays === 1) return ['tomorrow']
        if (diffDays <= 7) return ['next_7_days']
        return ['later']
      }
      const d = new Date(range.start)
      const y = d.getUTCFullYear()
      const m = String(d.getUTCMonth() + 1).padStart(2, '0')
      switch (rule.by ?? 'month') {
        case 'year':
          return [String(y)]
        case 'month':
          return [`${String(y)}-${m}`]
        case 'week': {
          const start = dayStart(range.start) - d.getUTCDay() * DAY
          return [new Date(start).toISOString().slice(0, 10)]
        }
        default:
          return [new Date(dayStart(range.start)).toISOString().slice(0, 10)]
      }
    }
    default:
      return [valueToText(property, value as PropertyValue | undefined)]
  }
}

function groupLabel(
  property: Property,
  rule: GroupRule,
  key: string,
  personNames?: ReadonlyMap<string, string>,
): string {
  if (key === '') {
    if (
      (property.type === 'date' || property.type === 'created_time' || property.type === 'last_edited_time') &&
      rule.by === 'relative'
    )
      return 'No date'
    return `No ${property.name}`
  }
  if (property.type === 'status' && rule.statusBy === 'group') {
    return property.config.groups.find((g) => g.id === key)?.name ?? key
  }
  if (property.type === 'select' || property.type === 'multi_select' || property.type === 'status')
    return (property.config as PropertyConfigs['select']).options.find((o) => o.id === key)?.name ?? key
  if (property.type === 'checkbox') return key === 'checked' ? 'Checked' : 'Unchecked'
  if (property.type === 'verification') return key === 'verified' ? 'Verified' : 'Unverified'
  if (property.type === 'person' || property.type === 'created_by' || property.type === 'last_edited_by')
    return personNames?.get(key) ?? key
  if (
    (property.type === 'date' || property.type === 'created_time' || property.type === 'last_edited_time') &&
    rule.by === 'relative'
  )
    return RELATIVE_BUCKET_LABEL[key] ?? key
  return key
}

/** Splits rows into groups. Select-like groups follow option order (or the rule's manual order); others sort by key. */
export function groupRows(
  schema: DatabaseSchema,
  rows: readonly StoredRow[],
  rule: GroupRule,
  ctx?: QueryContext,
): RowGroup[] {
  const property = schema.properties.find((p) => p.id === rule.property)
  if (!property) return [{ key: '', label: 'All', rows: [...rows] }]
  const map = new Map<string, StoredRow[]>()
  const personNames = new Map<string, string>()
  if (property.type === 'status' && rule.statusBy === 'group') {
    for (const g of property.config.groups) map.set(g.id, [])
    map.set('', [])
  } else if (property.type === 'select' || property.type === 'status' || property.type === 'multi_select') {
    for (const option of (property.config as PropertyConfigs['select']).options) map.set(option.id, [])
    map.set('', [])
  } else if (property.type === 'person') {
    for (const person of property.config.people) {
      map.set(person.id, [])
      personNames.set(person.id, person.name)
    }
    map.set('', [])
  } else if (property.type === 'checkbox') {
    map.set('unchecked', [])
    map.set('checked', [])
  } else if (property.type === 'verification') {
    map.set('verified', [])
    map.set('unverified', [])
  } else if (
    (property.type === 'date' || property.type === 'created_time' || property.type === 'last_edited_time') &&
    rule.by === 'relative'
  ) {
    for (const [k] of RELATIVE_BUCKETS) map.set(k, [])
    map.set('', [])
  } else {
    map.set('', [])
  }
  for (const row of rows) {
    if (property.type === 'person' || property.type === 'created_by' || property.type === 'last_edited_by') {
      for (const person of peopleList(cellValue(property, row))) personNames.set(person.id, person.name)
    }
    for (const key of groupKeys(property, rule, row, ctx)) (map.get(key) ?? map.set(key, []).get(key))?.push(row)
  }
  let keys = [...map.keys()]
  const isRelativeDate =
    (property.type === 'date' || property.type === 'created_time' || property.type === 'last_edited_time') &&
    rule.by === 'relative'
  const natural =
    property.type === 'select' ||
    property.type === 'status' ||
    property.type === 'multi_select' ||
    property.type === 'checkbox' ||
    property.type === 'verification' ||
    isRelativeDate
  if (isRelativeDate) {
    // Keep Overdue -> Today -> Tomorrow -> Next 7 days -> Later -> No date order.
    keys = [...keys.filter((k) => k !== ''), ...keys.filter((k) => k === '')]
  } else if (!natural) {
    keys = keys
      .filter((k) => k !== '')
      .sort((a, b) => (personNames.get(a) ?? a).localeCompare(personNames.get(b) ?? b, 'en', { numeric: true }))
      .concat(map.has('') ? [''] : [])
  } else {
    keys = [...keys.filter((k) => k === ''), ...keys.filter((k) => k !== '')]
  }
  const manual = rule.order.filter((k) => keys.includes(k))
  keys = [...manual, ...keys.filter((k) => !manual.includes(k))]
  return keys
    .filter((k) => !rule.hidden.includes(k))
    .filter((k) => !(rule.hideEmpty && (map.get(k)?.length ?? 0) === 0))
    .map((key) => ({ key, label: groupLabel(property, rule, key, personNames), rows: map.get(key) ?? [] }))
}

// ---- calculations -----------------------------------------------------------------------------------------

export type CalcResult = number | string | null

/** Which calculations a property type offers. */
export function calculationsFor(type: PropertyType): readonly Calculation[] {
  const common: Calculation[] = [
    'none',
    'count',
    'count_values',
    'count_unique',
    'count_empty',
    'count_not_empty',
    'percent_empty',
    'percent_not_empty',
  ]
  switch (type) {
    case 'number':
    case 'unique_id':
      return [...common, 'sum', 'average', 'median', 'min', 'max', 'range']
    case 'date':
    case 'created_time':
    case 'last_edited_time':
      return [...common, 'earliest', 'latest', 'date_range']
    case 'checkbox':
      return ['none', 'count', 'checked', 'unchecked', 'percent_checked', 'percent_unchecked']
    default:
      return common
  }
}

const isEmptyCell = (property: Property, row: StoredRow): boolean => {
  const probe: FilterCondition = { property: property.id, op: 'is_empty' }
  return matchCondition(property, probe, row, { now: 0 })
}

/** One column calculation over a set of rows. Percentages are 0 to 100. */
export function calculate(property: Property, rows: readonly StoredRow[], fn: Calculation): CalcResult {
  if (fn === 'none') return null
  if (fn === 'count') return rows.length
  const total = rows.length
  const empties = rows.filter((r) => isEmptyCell(property, r)).length
  const filled = rows.filter((r) => !isEmptyCell(property, r))
  const pct = (n: number) => (total === 0 ? 0 : (n / total) * 100)
  switch (fn) {
    case 'count_empty':
      return empties
    case 'count_not_empty':
    case 'count_values':
      return filled.length
    case 'percent_empty':
      return pct(empties)
    case 'percent_not_empty':
      return pct(filled.length)
    case 'count_unique': {
      const keys = new Set<string>()
      for (const row of filled)
        for (const key of groupKeys(property, { property: property.id, hideEmpty: false, order: [], hidden: [] }, row))
          keys.add(key)
      return keys.size
    }
    case 'checked':
      return rows.filter((r) => r.values[property.id] === true).length
    case 'unchecked':
      return rows.filter((r) => r.values[property.id] !== true).length
    case 'percent_checked':
      return pct(rows.filter((r) => r.values[property.id] === true).length)
    case 'percent_unchecked':
      return pct(rows.filter((r) => r.values[property.id] !== true).length)
  }
  const numbers = filled
    .map((r) => cellValue(property, r))
    .filter((v): v is number => typeof v === 'number')
    .sort((a, b) => a - b)
  switch (fn) {
    case 'sum':
      return numbers.reduce((s, n) => s + n, 0)
    case 'average':
      return numbers.length ? numbers.reduce((s, n) => s + n, 0) / numbers.length : null
    case 'median': {
      if (!numbers.length) return null
      const mid = Math.floor(numbers.length / 2)
      return numbers.length % 2 ? (numbers[mid] ?? null) : ((numbers[mid - 1] ?? 0) + (numbers[mid] ?? 0)) / 2
    }
    case 'min':
      return numbers[0] ?? null
    case 'max':
      return numbers[numbers.length - 1] ?? null
    case 'range':
      return numbers.length ? (numbers[numbers.length - 1] ?? 0) - (numbers[0] ?? 0) : null
  }
  const dates = filled.flatMap((r) => {
    const range = dateRange(cellValue(property, r), property)
    return range ? [range] : []
  })
  if (!dates.length) return null
  const earliest = Math.min(...dates.map((d) => d.start))
  const latest = Math.max(...dates.map((d) => d.end))
  switch (fn) {
    case 'earliest':
      return new Date(earliest).toISOString()
    case 'latest':
      return new Date(latest).toISOString()
    case 'date_range':
      return Math.round((latest - earliest) / DAY)
  }
  return null
}

// ---- view query -------------------------------------------------------------------------------------------

export interface ViewResult {
  /** Rows after filter and sort, before grouping. */
  readonly rows: StoredRow[]
  /** Present when the view groups. Sub-groups are nested in `groups[i].sub` when the view has a sub-group. */
  readonly groups: (RowGroup & { readonly sub?: RowGroup[] })[] | null
  /** Calculation per property id for the whole result. */
  readonly calculations: Readonly<Record<string, CalcResult>>
}

export function queryView(
  schema: DatabaseSchema,
  rows: readonly StoredRow[],
  view: View,
  ctx: QueryContext,
  extra?: FilterNode | null,
): ViewResult {
  if (view.filter) validateFilter(schema, view.filter)
  if (extra) validateFilter(schema, extra)
  const filtered = rows.filter(
    (r) => matchesFilter(schema, view.filter, r, ctx) && matchesFilter(schema, extra ?? null, r, ctx),
  )
  const sorted = sortRows(schema, filtered, view.sorts)
  const groups = view.group
    ? groupRows(schema, sorted, view.group, ctx).map((g) => ({
        ...g,
        ...(view.subGroup ? { sub: groupRows(schema, g.rows, view.subGroup, ctx) } : {}),
      }))
    : null
  const calculations: Record<string, CalcResult> = {}
  for (const [id, fn] of Object.entries(view.calculations)) {
    const property = schema.properties.find((p) => p.id === id)
    if (property) calculations[id] = calculate(property, sorted, fn)
  }
  return { rows: sorted, groups, calculations }
}
