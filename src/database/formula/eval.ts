import { parseFormula, type Expr } from './parser'

/** A date or date-time as milliseconds since the epoch (UTC). `time` says whether the time of day is meaningful. */
export interface FDate {
  readonly kind: 'date'
  readonly ms: number
  readonly time: boolean
}

/** A related page/row object exposed to Formulas 2.0 (`current.prop("Hours")`). */
export interface FPage {
  readonly kind: 'page'
  readonly id: string
  readonly title: string
  readonly prop: (name: string) => FValue
}

/** One styled text run produced by `style()` or `link()`. */
export interface FStyleSpan {
  readonly text: string
  readonly styles?: readonly string[]
  readonly url?: string
}

/** Rich formatted text value returned by `style()` or span concatenation. */
export interface FStyled {
  readonly kind: 'styled'
  readonly spans: readonly FStyleSpan[]
}

/** A validated hyperlink returned by `link(label, url)`. */
export interface FLink {
  readonly kind: 'link'
  readonly label: string
  readonly url: string
}

export type FValue = number | string | boolean | FDate | FPage | FStyled | FLink | readonly FValue[] | null

export class FormulaRuntimeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FormulaRuntimeError'
  }
}

export interface FormulaContext {
  /** The value of a property by name. Unknown names throw FormulaRuntimeError. */
  readonly prop: (name: string) => FValue
  readonly now: number
}

export type FormulaResult =
  { readonly ok: true; readonly value: FValue } | { readonly ok: false; readonly message: string }

const MAX_STEPS = 200_000
const MAX_LIST = 100_000
const DAY = 86_400_000

const isDate = (v: unknown): v is FDate =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && (v as FDate).kind === 'date'
export const isPage = (v: unknown): v is FPage =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && (v as FPage).kind === 'page'
export const isStyled = (v: unknown): v is FStyled =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && (v as FStyled).kind === 'styled'
export const isLink = (v: unknown): v is FLink =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && (v as FLink).kind === 'link'
const isList = (v: unknown): v is readonly FValue[] => Array.isArray(v)

const VALID_STYLES = new Set([
  'b',
  'bold',
  'i',
  'italic',
  'u',
  'underline',
  's',
  'strikethrough',
  'c',
  'code',
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
  'gray_background',
  'brown_background',
  'orange_background',
  'yellow_background',
  'green_background',
  'blue_background',
  'purple_background',
  'pink_background',
  'red_background',
])

const normalizeStyleToken = (raw: string): string | null => {
  const token = raw.trim().toLowerCase()
  if (!VALID_STYLES.has(token)) return null
  if (token === 'bold') return 'b'
  if (token === 'italic') return 'i'
  if (token === 'underline') return 'u'
  if (token === 'strikethrough') return 's'
  if (token === 'code') return 'c'
  return token
}

const safeLinkUrl = (raw: string): string | null => {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? trimmed : null
  } catch {
    return null
  }
}

export function toSpans(v: FValue): readonly FStyleSpan[] {
  if (v === null) return []
  if (isStyled(v)) return v.spans
  if (isLink(v)) return [{ text: v.label, ...(v.url ? { url: v.url } : {}) }]
  const text = toText(v)
  return text ? [{ text }] : []
}

export const typeName = (v: FValue): string =>
  v === null
    ? 'empty'
    : isList(v)
      ? 'list'
      : isDate(v)
        ? 'date'
        : isPage(v)
          ? 'page'
          : isStyled(v) || isLink(v)
            ? 'string'
            : typeof v

const fail = (message: string): never => {
  throw new FormulaRuntimeError(message)
}

export const truthy = (v: FValue): boolean =>
  v === null
    ? false
    : typeof v === 'boolean'
      ? v
      : typeof v === 'number'
        ? v !== 0
        : typeof v === 'string'
          ? v !== ''
          : isStyled(v)
            ? toText(v) !== ''
            : isLink(v)
              ? v.label !== '' || v.url !== ''
              : true

export const toText = (v: FValue): string => {
  if (v === null) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1e12) / 1e12) : 'NaN'
  if (typeof v === 'boolean') return String(v)
  if (isPage(v)) return v.title
  if (isStyled(v)) return v.spans.map((s) => s.text).join('')
  if (isLink(v)) return v.url ? `${v.label} (${v.url})` : v.label
  if (isDate(v))
    return new Date(v.ms)
      .toISOString()
      .slice(0, v.time ? 16 : 10)
      .replace('T', ' ')
  return v.map(toText).join(', ')
}

const num = (v: FValue, what = 'a number'): number => {
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
  if (isDate(v)) return v.ms
  return fail(`Expected ${what}, got ${typeName(v)}.`)
}
const str = (v: FValue): string => toText(v)
const list = (v: FValue): readonly FValue[] => (isList(v) ? v : fail(`Expected a list, got ${typeName(v)}.`))
const date = (v: FValue): FDate => {
  if (isDate(v)) return v
  if (typeof v === 'string') {
    const t = /^\d{4}-\d{2}-\d{2}$/.test(v)
      ? Date.parse(`${v}T00:00:00Z`)
      : Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(v) ? v : `${v}Z`)
    if (Number.isFinite(t)) return { kind: 'date', ms: t, time: v.length > 10 }
  }
  if (typeof v === 'number') return { kind: 'date', ms: v, time: true }
  return fail(`Expected a date, got ${typeName(v)}.`)
}

export function equal(a: FValue, b: FValue): boolean {
  if (a === null || b === null) return a === b
  if (isDate(a) && isDate(b)) return a.ms === b.ms
  if (isPage(a) && isPage(b)) return a.id === b.id
  if (isPage(a) && typeof b === 'string') return a.title === b
  if (typeof a === 'string' && isPage(b)) return a === b.title
  if (isStyled(a) || isStyled(b) || isLink(a) || isLink(b)) return toText(a) === toText(b)
  if (isList(a) && isList(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i] as FValue))
  return a === b
}

export function compare(a: FValue, b: FValue): number {
  if (isDate(a) && isDate(b)) return a.ms - b.ms
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (isPage(a) && isPage(b)) return a.title < b.title ? -1 : a.title > b.title ? 1 : 0
  if ((typeof a === 'string' || isStyled(a) || isLink(a)) && (typeof b === 'string' || isStyled(b) || isLink(b))) {
    const sa = toText(a)
    const sb = toText(b)
    return sa < sb ? -1 : sa > sb ? 1 : 0
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b)
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  return fail(`Cannot compare ${typeName(a)} with ${typeName(b)}.`)
}

type Eager = (args: FValue[], ctx: FormulaContext) => FValue
interface Spec {
  readonly min: number
  readonly max: number
  readonly run: Eager
}
const f = (min: number, max: number, run: Eager): Spec => ({ min, max, run })
const many = Number.POSITIVE_INFINITY

const parts = (ms: number) => new Date(ms)
const addUnit = (d: FDate, n: number, unit: string): FDate => {
  const u = unit.replace(/s$/, '')
  const dt = parts(d.ms)
  switch (u) {
    case 'year':
      dt.setUTCFullYear(dt.getUTCFullYear() + n)
      break
    case 'quarter':
      dt.setUTCMonth(dt.getUTCMonth() + 3 * n)
      break
    case 'month':
      dt.setUTCMonth(dt.getUTCMonth() + n)
      break
    case 'week':
      dt.setUTCDate(dt.getUTCDate() + 7 * n)
      break
    case 'day':
      dt.setUTCDate(dt.getUTCDate() + n)
      break
    case 'hour':
      return { kind: 'date', ms: d.ms + n * 3_600_000, time: true }
    case 'minute':
      return { kind: 'date', ms: d.ms + n * 60_000, time: true }
    default:
      return fail(`Unknown date unit "${unit}".`)
  }
  return { kind: 'date', ms: dt.getTime(), time: d.time }
}
const between = (a: FDate, b: FDate, unit: string): number => {
  const u = unit.replace(/s$/, '')
  const x = parts(a.ms)
  const y = parts(b.ms)
  const months = (x.getUTCFullYear() - y.getUTCFullYear()) * 12 + (x.getUTCMonth() - y.getUTCMonth())
  const adj = (m: number) => {
    const shifted = addUnit(b, m, 'month').ms
    return m > 0 && shifted > a.ms ? m - 1 : m < 0 && shifted < a.ms ? m + 1 : m
  }
  switch (u) {
    case 'year':
      return Math.trunc(adj(months) / 12)
    case 'quarter':
      return Math.trunc(adj(months) / 3)
    case 'month':
      return adj(months)
    case 'week':
      return Math.trunc((a.ms - b.ms) / (7 * DAY))
    case 'day':
      return Math.trunc((a.ms - b.ms) / DAY)
    case 'hour':
      return Math.trunc((a.ms - b.ms) / 3_600_000)
    case 'minute':
      return Math.trunc((a.ms - b.ms) / 60_000)
    default:
      return fail(`Unknown date unit "${unit}".`)
  }
}
const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
function formatDate(d: FDate, pattern: string): string {
  const t = parts(d.ms)
  const map: Record<string, string> = {
    YYYY: String(t.getUTCFullYear()),
    YY: pad(t.getUTCFullYear() % 100),
    MMMM: MONTHS[t.getUTCMonth()] as string,
    MMM: (MONTHS[t.getUTCMonth()] as string).slice(0, 3),
    MM: pad(t.getUTCMonth() + 1),
    M: String(t.getUTCMonth() + 1),
    DD: pad(t.getUTCDate()),
    D: String(t.getUTCDate()),
    dddd: WEEKDAYS[t.getUTCDay()] as string,
    ddd: (WEEKDAYS[t.getUTCDay()] as string).slice(0, 3),
    HH: pad(t.getUTCHours()),
    mm: pad(t.getUTCMinutes()),
    ss: pad(t.getUTCSeconds()),
  }
  return pattern.replace(/YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|mm|ss/g, (m) => map[m] ?? m)
}

const sortValues = (xs: readonly FValue[]) => [...xs].sort(compare)
const unique = (xs: readonly FValue[]) => xs.filter((x, i) => xs.findIndex((y) => equal(x, y)) === i)
const numbers = (args: FValue[]): number[] => args.flatMap((a) => (isList(a) ? a.map((x) => num(x)) : [num(a)]))
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length === 0 ? null : s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2
}
const checkLen = (n: number) => (n > MAX_LIST ? fail('That list would be too long.') : n)

/**
 * Regular expressions come from formula text, so they are limited: short patterns, no back-references, no
 * lookaround, and no quantified groups (the usual cause of runaway matching).
 */
const safeRegex = (pattern: string, flags = ''): RegExp => {
  if (pattern.length > 200) return fail('That pattern is too long.')
  if (/\\[1-9]|\(\?[=!<]|\)[*+{]/.test(pattern)) return fail('That pattern uses a feature that is not allowed.')
  try {
    return new RegExp(pattern, flags)
  } catch {
    return fail('That is not a valid pattern.')
  }
}

/** Functions with plain (already evaluated) arguments. */
export const FUNCTIONS: Readonly<Record<string, Spec>> = {
  // logic
  not: f(1, 1, ([a]) => !truthy(a as FValue)),
  empty: f(1, 1, ([a]) => a === null || a === '' || (isList(a) && a.length === 0)),
  equal: f(2, 2, ([a, b]) => equal(a as FValue, b as FValue)),
  unequal: f(2, 2, ([a, b]) => !equal(a as FValue, b as FValue)),
  // math
  abs: f(1, 1, ([a]) => Math.abs(num(a as FValue))),
  ceil: f(1, 1, ([a]) => Math.ceil(num(a as FValue))),
  floor: f(1, 1, ([a]) => Math.floor(num(a as FValue))),
  round: f(1, 2, ([a, d]) => {
    const k = 10 ** (d === undefined ? 0 : num(d))
    const x = num(a as FValue) * k
    return (Math.sign(x) * Math.round(Math.abs(x))) / k
  }),
  sqrt: f(1, 1, ([a]) => Math.sqrt(num(a as FValue))),
  cbrt: f(1, 1, ([a]) => Math.cbrt(num(a as FValue))),
  exp: f(1, 1, ([a]) => Math.exp(num(a as FValue))),
  log10: f(1, 1, ([a]) => Math.log10(num(a as FValue))),
  log2: f(1, 1, ([a]) => Math.log2(num(a as FValue))),
  add: f(2, 2, ([a, b]) => num(a as FValue) + num(b as FValue)),
  subtract: f(2, 2, ([a, b]) => num(a as FValue) - num(b as FValue)),
  multiply: f(2, 2, ([a, b]) => num(a as FValue) * num(b as FValue)),
  divide: f(2, 2, ([a, b]) => {
    const d = num(b as FValue)
    return d === 0 ? fail('Cannot divide by zero.') : num(a as FValue) / d
  }),
  count: f(1, 1, ([xs]) => list(xs as FValue).length),
  padStart: f(3, 3, ([a, n, p]) => str(a as FValue).padStart(checkLen(num(n as FValue)), str(p as FValue))),
  padEnd: f(3, 3, ([a, n, p]) => str(a as FValue).padEnd(checkLen(num(n as FValue)), str(p as FValue))),
  link: f(2, 2, ([label, url]) => {
    const labelText = str(label as FValue)
    const rawUrl = str(url as FValue)
    const valid = safeLinkUrl(rawUrl)
    return { kind: 'link', label: labelText, url: valid ?? '' }
  }),
  style: f(1, many, ([a, ...rest]) => {
    const tokens = rest.map((t) => normalizeStyleToken(str(t))).filter((t): t is string => t !== null)
    const base = toSpans(a as FValue)
    if (tokens.length === 0) return { kind: 'styled', spans: base }
    return {
      kind: 'styled',
      spans: base.map((span) => ({
        ...span,
        styles: [...new Set([...(span.styles ?? []), ...tokens])],
      })),
    }
  }),
  unstyle: f(1, 2, ([a, target]) => {
    if (!isStyled(a)) return toText(a as FValue)
    if (target === undefined) return toText(a)
    const drop = normalizeStyleToken(str(target))
    if (!drop) return a
    return {
      kind: 'styled',
      spans: a.spans.map((span) => ({
        ...span,
        styles: (span.styles ?? []).filter((s) => s !== drop),
      })),
    }
  }),
  id: f(0, 1, ([a]) => (isPage(a) ? a.id : '')),
  test: f(2, 2, ([a, p]) => safeRegex(str(p as FValue)).test(str(a as FValue).slice(0, 10_000))),
  replaceRegex: f(3, 3, ([a, p, y]) =>
    str(a as FValue)
      .slice(0, 10_000)
      .replace(safeRegex(str(p as FValue), 'g'), () => str(y as FValue)),
  ),
  dateRange: f(2, 2, ([a, b]) => [date(a as FValue), date(b as FValue)]),
  dateStart: f(1, 1, ([a]) => (isList(a) ? (a[0] ?? null) : date(a as FValue))),
  dateEnd: f(1, 1, ([a]) => (isList(a) ? (a[1] ?? null) : date(a as FValue))),
  start: f(1, 1, ([a]) => (isList(a) ? (a[0] ?? null) : date(a as FValue))),
  end: f(1, 1, ([a]) => (isList(a) ? (a[1] ?? null) : date(a as FValue))),
  ln: f(1, 1, ([a]) => Math.log(num(a as FValue))),
  sign: f(1, 1, ([a]) => Math.sign(num(a as FValue))),
  pow: f(2, 2, ([a, b]) => num(a as FValue) ** num(b as FValue)),
  mod: f(2, 2, ([a, b]) => num(a as FValue) % num(b as FValue)),
  pi: f(0, 0, () => Math.PI),
  e: f(0, 0, () => Math.E),
  min: f(1, many, (a) => Math.min(...numbers(a))),
  max: f(1, many, (a) => Math.max(...numbers(a))),
  sum: f(1, many, (a) => numbers(a).reduce((x, y) => x + y, 0)),
  mean: f(1, many, (a) => {
    const xs = numbers(a)
    return xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null
  }),
  median: f(1, many, (a) => median(numbers(a))),
  toNumber: f(1, 1, ([a]) => {
    const v = a as FValue
    if (typeof v === 'string') {
      const n = Number(v.trim())
      return v.trim() !== '' && Number.isFinite(n) ? n : fail(`Cannot turn "${v}" into a number.`)
    }
    return num(v)
  }),
  // text
  length: f(1, 1, ([a]) => (isList(a) ? a.length : str(a as FValue).length)),
  lower: f(1, 1, ([a]) => str(a as FValue).toLowerCase()),
  upper: f(1, 1, ([a]) => str(a as FValue).toUpperCase()),
  trim: f(1, 1, ([a]) => str(a as FValue).trim()),
  format: f(1, 1, ([a]) => toText(a as FValue)),
  repeat: f(2, 2, ([a, n]) => str(a as FValue).repeat(checkLen(Math.max(0, num(n as FValue))))),
  replace: f(3, 3, ([a, x, y]) => str(a as FValue).replace(str(x as FValue), () => str(y as FValue))),
  replaceAll: f(3, 3, ([a, x, y]) =>
    str(a as FValue)
      .split(str(x as FValue))
      .join(str(y as FValue)),
  ),
  split: f(2, 2, ([a, sep]) => str(a as FValue).split(str(sep as FValue))),
  join: f(2, 2, ([xs, sep]) =>
    list(xs as FValue)
      .map(toText)
      .join(str(sep as FValue)),
  ),
  concat: f(1, many, (a) => {
    if (a.every(isList)) return a.flatMap((x) => [...(x as readonly FValue[])])
    if (a.some((x) => isStyled(x) || isLink(x))) return { kind: 'styled', spans: a.flatMap((x) => toSpans(x)) }
    return a.map(toText).join('')
  }),
  contains: f(2, 2, ([a, b]) =>
    isList(a) ? a.some((x) => equal(x, b as FValue)) : str(a as FValue).includes(str(b as FValue)),
  ),
  includes: f(2, 2, ([a, b]) => list(a as FValue).some((x) => equal(x, b as FValue))),
  slice: f(2, 3, ([a, s, e]) => {
    const from = num(s as FValue)
    const to = e === undefined ? undefined : num(e)
    return isList(a) ? a.slice(from, to) : str(a as FValue).slice(from, to)
  }),
  substring: f(2, 3, ([a, s, e]) => str(a as FValue).slice(num(s as FValue), e === undefined ? undefined : num(e))),
  // lists
  at: f(2, 2, ([xs, i]) => {
    const l = list(xs as FValue)
    const k = num(i as FValue)
    return l[k < 0 ? l.length + k : k] ?? null
  }),
  first: f(1, 1, ([xs]) => list(xs as FValue)[0] ?? null),
  last: f(1, 1, ([xs]) => list(xs as FValue).at(-1) ?? null),
  sort: f(1, 1, ([xs]) => sortValues(list(xs as FValue))),
  reverse: f(1, 1, ([xs]) => [...list(xs as FValue)].reverse()),
  unique: f(1, 1, ([xs]) => unique(list(xs as FValue))),
  flat: f(1, 1, ([xs]) => list(xs as FValue).flatMap((x) => (isList(x) ? [...x] : [x]))),
  // dates
  now: f(0, 0, (_a, ctx) => ({ kind: 'date', ms: ctx.now, time: true })),
  today: f(0, 0, (_a, ctx) => ({ kind: 'date', ms: Math.floor(ctx.now / DAY) * DAY, time: false })),
  fromTimestamp: f(1, 1, ([a]) => ({ kind: 'date', ms: num(a as FValue), time: true })),
  timestamp: f(1, 1, ([a]) => date(a as FValue).ms),
  year: f(1, 1, ([a]) => parts(date(a as FValue).ms).getUTCFullYear()),
  month: f(1, 1, ([a]) => parts(date(a as FValue).ms).getUTCMonth() + 1),
  date: f(1, 1, ([a]) => parts(date(a as FValue).ms).getUTCDate()),
  day: f(1, 1, ([a]) => parts(date(a as FValue).ms).getUTCDay() || 7),
  hour: f(1, 1, ([a]) => parts(date(a as FValue).ms).getUTCHours()),
  minute: f(1, 1, ([a]) => parts(date(a as FValue).ms).getUTCMinutes()),
  dateAdd: f(3, 3, ([a, n, u]) => addUnit(date(a as FValue), num(n as FValue), str(u as FValue))),
  dateSubtract: f(3, 3, ([a, n, u]) => addUnit(date(a as FValue), -num(n as FValue), str(u as FValue))),
  dateBetween: f(3, 3, ([a, b, u]) => between(date(a as FValue), date(b as FValue), str(u as FValue))),
  formatDate: f(2, 2, ([a, p]) => formatDate(date(a as FValue), str(p as FValue))),
  parseDate: f(1, 1, ([a]) => date(a as FValue)),
}

/** Names whose arguments run later (conditionals, bindings, and functions that take an expression per item). */
export const LAZY = new Set([
  'if',
  'ifs',
  'let',
  'lets',
  'and',
  'or',
  'map',
  'filter',
  'find',
  'findIndex',
  'some',
  'every',
  'sortBy',
])

interface Scope {
  readonly vars: ReadonlyMap<string, FValue>
}

class Run {
  steps = 0
  constructor(readonly ctx: FormulaContext) {}

  tick(): void {
    if (++this.steps > MAX_STEPS) fail('The formula is too heavy to calculate.')
  }

  eval(e: Expr, scope: Scope): FValue {
    this.tick()
    switch (e.kind) {
      case 'num':
      case 'str':
      case 'bool':
        return e.value
      case 'list':
        return e.items.map((x) => this.eval(x, scope))
      case 'ident': {
        if (scope.vars.has(e.name)) return scope.vars.get(e.name) as FValue
        return fail(`"${e.name}" is not defined. Use prop("${e.name}") for a property.`)
      }
      case 'unary': {
        const v = this.eval(e.arg, scope)
        return e.op === '-' ? -num(v) : !truthy(v)
      }
      case 'cond':
        return truthy(this.eval(e.test, scope)) ? this.eval(e.then, scope) : this.eval(e.otherwise, scope)
      case 'binary':
        return this.binary(e.op, e.left, e.right, scope)
      case 'call':
        return this.call(e.name, e.receiver ? [e.receiver, ...e.args] : e.args, scope)
    }
  }

  binary(op: string, l: Expr, r: Expr, scope: Scope): FValue {
    if (op === '&&') return truthy(this.eval(l, scope)) ? truthy(this.eval(r, scope)) : false
    if (op === '||') return truthy(this.eval(l, scope)) ? true : truthy(this.eval(r, scope))
    const a = this.eval(l, scope)
    const b = this.eval(r, scope)
    switch (op) {
      case '+':
        if (isStyled(a) || isStyled(b) || isLink(a) || isLink(b))
          return { kind: 'styled', spans: [...toSpans(a), ...toSpans(b)] }
        if (typeof a === 'string' || typeof b === 'string') return toText(a) + toText(b)
        return num(a) + num(b)
      case '-':
        return num(a) - num(b)
      case '*':
        return num(a) * num(b)
      case '/': {
        const d = num(b)
        return d === 0 ? fail('Division by zero.') : num(a) / d
      }
      case '%':
        return num(a) % num(b)
      case '^':
        return num(a) ** num(b)
      case '==':
        return equal(a, b)
      case '!=':
        return !equal(a, b)
      case '<':
        return compare(a, b) < 0
      case '>':
        return compare(a, b) > 0
      case '<=':
        return compare(a, b) <= 0
      case '>=':
        return compare(a, b) >= 0
    }
    return fail(`Unknown operator ${op}.`)
  }

  call(name: string, args: readonly Expr[], scope: Scope): FValue {
    const arity = (min: number, max: number) => {
      if (args.length < min || args.length > max)
        fail(
          `${name}() takes ${min === max ? String(min) : `${String(min)} to ${max === many ? 'any number of' : String(max)}`} argument${max === 1 ? '' : 's'}, got ${String(args.length)}.`,
        )
    }
    switch (name) {
      case 'prop': {
        arity(1, 2)
        if (args.length === 2) {
          const recv = this.eval(args[0] as Expr, scope)
          const nameArg = str(this.eval(args[1] as Expr, scope))
          if (recv === null) return null
          if (!isPage(recv)) fail(`Cannot read prop("${nameArg}") from ${typeName(recv)}.`)
          return (recv as FPage).prop(nameArg)
        }
        return this.ctx.prop(str(this.eval(args[0] as Expr, scope)))
      }
      case 'if': {
        arity(3, 3)
        return truthy(this.eval(args[0] as Expr, scope))
          ? this.eval(args[1] as Expr, scope)
          : this.eval(args[2] as Expr, scope)
      }
      case 'ifs': {
        if (args.length < 3 || args.length % 2 === 0)
          fail('ifs() needs pairs of condition and value, then a final default.')
        for (let i = 0; i + 1 < args.length; i += 2) {
          if (truthy(this.eval(args[i] as Expr, scope))) return this.eval(args[i + 1] as Expr, scope)
        }
        return this.eval(args[args.length - 1] as Expr, scope)
      }
      case 'and':
      case 'or': {
        arity(1, many)
        for (const a of args) {
          const t = truthy(this.eval(a, scope))
          if (name === 'and' && !t) return false
          if (name === 'or' && t) return true
        }
        return name === 'and'
      }
      case 'let':
      case 'lets': {
        if (args.length < 3 || args.length % 2 === 0) fail(`${name}() needs name, value pairs and a final expression.`)
        const vars = new Map(scope.vars)
        for (let i = 0; i + 1 < args.length; i += 2) {
          const n = args[i] as Expr
          if (n.kind !== 'ident') fail(`${name}() needs a plain name to bind.`)
          vars.set((n as { name: string }).name, this.eval(args[i + 1] as Expr, { vars }))
        }
        return this.eval(args[args.length - 1] as Expr, { vars })
      }
      case 'map':
      case 'filter':
      case 'find':
      case 'findIndex':
      case 'some':
      case 'every':
      case 'sortBy': {
        arity(2, 2)
        const items = list(this.eval(args[0] as Expr, scope))
        const body = args[1] as Expr
        const at = (item: FValue, index: number) => {
          const vars = new Map(scope.vars)
          vars.set('current', item)
          vars.set('index', index)
          return this.eval(body, { vars })
        }
        switch (name) {
          case 'map':
            return items.map(at)
          case 'filter':
            return items.filter((x, i) => truthy(at(x, i)))
          case 'find':
            return items.find((x, i) => truthy(at(x, i))) ?? null
          case 'findIndex':
            return items.findIndex((x, i) => truthy(at(x, i)))
          case 'some':
            return items.some((x, i) => truthy(at(x, i)))
          case 'every':
            return items.every((x, i) => truthy(at(x, i)))
          default:
            return items
              .map((x, i) => ({ x, k: at(x, i) }))
              .sort((a, b) => compare(a.k, b.k))
              .map((p) => p.x)
        }
      }
    }
    const spec = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined
    if (!spec) return fail(`There is no function called "${name}".`)
    arity(spec.min, spec.max)
    return spec.run(
      args.map((a) => this.eval(a, scope)),
      this.ctx,
    )
  }
}

/** Evaluates a parsed formula. Errors come back as a message, never as an exception. */
export function evaluateExpr(expr: Expr, ctx: FormulaContext): FormulaResult {
  try {
    return { ok: true, value: new Run(ctx).eval(expr, { vars: new Map() }) }
  } catch (error) {
    if (error instanceof FormulaRuntimeError) return { ok: false, message: error.message }
    if (error instanceof RangeError) return { ok: false, message: 'The formula is too deeply nested.' }
    throw error
  }
}

/** Parses and evaluates in one step. Syntax errors come back as messages too. */
export function evaluateFormula(source: string, ctx: FormulaContext): FormulaResult {
  let expr: Expr
  try {
    expr = parseFormula(source)
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Invalid formula.' }
  }
  return evaluateExpr(expr, ctx)
}

/** Infers the database FormulaResultType from a sample evaluated formula value. */
export function inferResultTypeFromValue(value: FValue): 'text' | 'number' | 'checkbox' | 'date' {
  if (typeof value === 'number') return 'number'
  if (typeof value === 'boolean') return 'checkbox'
  if (isDate(value)) return 'date'
  return 'text'
}

/** Best-effort static/dynamic inference of formula result type from expression text and optional sample result. */
export function inferFormulaResultType(
  expression: string,
  sampleValue?: FValue,
): 'text' | 'number' | 'checkbox' | 'date' {
  if (sampleValue !== undefined && sampleValue !== null) return inferResultTypeFromValue(sampleValue)
  const trimmed = expression.trim()
  if (!trimmed) return 'text'
  try {
    const ast = parseFormula(trimmed)
    switch (ast.kind) {
      case 'num':
        return 'number'
      case 'bool':
        return 'checkbox'
      case 'str':
        return 'text'
      case 'unary':
        return ast.op === '-' ? 'number' : 'checkbox'
      case 'binary':
        if (['==', '!=', '<', '>', '<=', '>=', '&&', '||'].includes(ast.op)) return 'checkbox'
        if (['-', '*', '/', '%', '^'].includes(ast.op)) return 'number'
        return 'text'
      case 'call':
        if (
          [
            'abs',
            'ceil',
            'floor',
            'round',
            'sqrt',
            'cbrt',
            'exp',
            'log10',
            'log2',
            'ln',
            'sign',
            'pow',
            'mod',
            'pi',
            'e',
            'add',
            'subtract',
            'multiply',
            'divide',
            'min',
            'max',
            'sum',
            'mean',
            'median',
            'count',
            'length',
            'toNumber',
            'dateBetween',
            'timestamp',
            'year',
            'month',
            'date',
            'day',
            'hour',
            'minute',
            'findIndex',
          ].includes(ast.name)
        )
          return 'number'
        if (
          ['not', 'empty', 'equal', 'unequal', 'and', 'or', 'contains', 'includes', 'some', 'every', 'test'].includes(
            ast.name,
          )
        )
          return 'checkbox'
        if (
          [
            'now',
            'today',
            'parseDate',
            'fromTimestamp',
            'dateAdd',
            'dateSubtract',
            'dateStart',
            'dateEnd',
            'start',
            'end',
          ].includes(ast.name)
        )
          return 'date'
        return 'text'
      default:
        return 'text'
    }
  } catch {
    return 'text'
  }
}
