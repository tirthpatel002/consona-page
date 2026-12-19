import { parseFormula } from './formula/parser'
import {
  CALCULATIONS,
  FORMULA_RESULT_TYPES,
  type FormulaResultType,
  type RollupCalculation,
  COLORS,
  PROPERTY_TYPES,
  type Color,
  type DateFormatOption,
  type DateReminderOption,
  type DateValue,
  type FileValue,
  type NumberFormat,
  type NumberShowAs,
  type PersonValue,
  type PropertyConfigs,
  type PropertyType,
  type PropertyValues,
  type ActionStep,
  type FilterNode,
  type SelectOption,
  type StatusGroup,
  type StatusShowAs,
  type VerificationValue,
} from './types'
import type { JsonValue } from '../editor/core/json'

export type Parsed<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }
const good = <T>(value: T): Parsed<T> => ({ ok: true, value })
const bad = (message: string): Parsed<never> => ({ ok: false, message })

/** What a property type knows about itself. New types register here; nothing else switches on the type name. */
export interface PropertyTypeDef<T extends PropertyType> {
  readonly type: T
  readonly label: string
  /** Computed types are filled by the store from row facts and cannot be written. */
  readonly computed: boolean
  /** Read-only after creation (computed or allocated by the store). */
  readonly readOnly: boolean
  defaultConfig(): PropertyConfigs[T]
  parseConfig(raw: unknown): Parsed<PropertyConfigs[T]>
  parseValue(raw: unknown, config: PropertyConfigs[T]): Parsed<PropertyValues[T]>
  isEmpty(value: PropertyValues[T] | undefined): boolean
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const MAX_TEXT = 100_000
const MAX_TITLE = 2_000
const MAX_OPTIONS = 200
const ID = /^[A-Za-z0-9_-]{1,64}$/

const emptyConfig = (raw: unknown): Parsed<Record<string, never>> =>
  raw === undefined || (isRecord(raw) && Object.keys(raw).length === 0) ? good({}) : bad('This type has no settings.')

function stringValue(max: number, label: string) {
  return (raw: unknown): Parsed<string> => {
    if (typeof raw !== 'string') return bad(`${label} must be text.`)
    if (raw.length > max) return bad(`${label} is limited to ${String(max)} characters.`)
    return good(raw)
  }
}

function simple<
  T extends
    | 'title'
    | 'text'
    | 'checkbox'
    | 'url'
    | 'email'
    | 'phone'
    | 'files'
    | 'place'
    | 'created_time'
    | 'last_edited_time'
    | 'created_by'
    | 'last_edited_by'
    | 'verification',
>(
  type: T,
  label: string,
  rest: Pick<PropertyTypeDef<T>, 'parseValue' | 'isEmpty'> & Partial<Pick<PropertyTypeDef<T>, 'computed' | 'readOnly'>>,
): PropertyTypeDef<T> {
  return {
    type,
    label,
    computed: rest.computed ?? false,
    readOnly: rest.readOnly ?? false,
    defaultConfig: () => ({}) as PropertyConfigs[T],
    parseConfig: (raw) => emptyConfig(raw) as Parsed<PropertyConfigs[T]>,
    parseValue: rest.parseValue,
    isEmpty: rest.isEmpty,
  }
}

const textEmpty = (v: string | undefined) => v === undefined || v === ''

const SAFE_SCHEMES = new Set(['http', 'https', 'mailto', 'tel'])
export const SAFE_MEDIA_DATA_URL =
  /^data:(image\/(png|jpeg|gif|webp|avif)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+|application\/pdf);base64,/i
export const SAFE_RASTER_DATA_URL = /^data:image\/(png|jpeg|gif|webp|avif);/i
const MAX_INLINE_FILE_URL = 3_000_000
const MAX_AVATAR_URL = 512 * 1024

export const schemeOf = (text: string): string | null =>
  /^([a-z][a-z0-9+.-]*):/i.exec(text.trim())?.[1]?.toLowerCase() ?? null

/** Strictly allows http: and https: URLs only (rejects javascript:, data:, file:, etc.). */
export function isHttpUrl(text: string): boolean {
  try {
    const u = new URL(text.trim())
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

/** Safe raster image URL: http(s) or non-SVG raster data:image/* URL. */
export function isSafeImageUrl(text: string): boolean {
  const trimmed = text.trim()
  return isHttpUrl(trimmed) || SAFE_RASTER_DATA_URL.test(trimmed)
}

/** Safe inline media data URL for file uploads (no HTML, no SVG). */
export function isSafeMediaDataUrl(text: string): boolean {
  return SAFE_MEDIA_DATA_URL.test(text.trim())
}

/** Parses stored action steps (button configs, automations), dropping anything malformed. */
export function parseActionSteps(raw: unknown): readonly ActionStep[] {
  if (!Array.isArray(raw)) return []
  const out: ActionStep[] = []
  for (const item of raw) {
    if (!isRecord(item) || typeof item.do !== 'string') continue
    switch (item.do) {
      case 'editThisRow':
        if (isRecord(item.values)) out.push({ do: 'editThisRow', values: item.values })
        break
      case 'addRowTo':
        if (typeof item.database === 'string' && isRecord(item.values))
          out.push({ do: 'addRowTo', database: item.database, values: item.values })
        break
      case 'editRowsIn':
        if (typeof item.database === 'string' && isRecord(item.values))
          out.push({
            do: 'editRowsIn',
            database: item.database,
            values: item.values,
            ...(isRecord(item.filter) ? { filter: item.filter as FilterNode } : {}),
          })
        break
      case 'openThisPage':
        out.push({ do: 'openThisPage' })
        break
      case 'openUrl': {
        if (typeof item.url !== 'string') break
        const trimmed = item.url.trim()
        const scheme = schemeOf(trimmed)
        if (isHttpUrl(trimmed) || (scheme === null && /^\{\{/.test(trimmed))) {
          out.push({ do: 'openUrl', url: trimmed })
        }
        break
      }
      case 'external':
        if (typeof item.name === 'string')
          out.push({
            do: 'external',
            name: item.name,
            ...(item.payload !== undefined ? { payload: item.payload as JsonValue } : {}),
          })
        break
    }
  }
  return out
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/
const PHONE = /^[0-9+()\-.\s#*xX]{1,40}$/

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/
export function isIsoDate(text: string): boolean {
  if (!DATE.test(text) && !DATETIME.test(text)) return false
  const [y, m, d] = [Number(text.slice(0, 4)), Number(text.slice(5, 7)), Number(text.slice(8, 10))]
  const check = new Date(Date.UTC(y, m - 1, d))
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d
}

export const NUMBER_FORMATS: readonly NumberFormat[] = [
  'number',
  'number_with_commas',
  'percent',
  'dollar',
  'euro',
  'pound',
  'yen',
  'rupee',
  'cad',
  'aud',
  'chf',
  'cny',
]
export const DATE_FORMATS: readonly DateFormatOption[] = ['iso', 'us', 'eu', 'relative']
export const DATE_REMINDERS: readonly DateReminderOption[] = ['none', 'on_day', '1_day_before', '1_week_before']
const SHOW_AS: readonly NumberShowAs[] = ['number', 'bar', 'ring']
const STATUS_SHOW_AS: readonly StatusShowAs[] = ['select', 'checkbox']

function parseOptions(raw: unknown): Parsed<readonly SelectOption[]> {
  if (!Array.isArray(raw)) return bad('Options must be a list.')
  if (raw.length > MAX_OPTIONS) return bad(`At most ${String(MAX_OPTIONS)} options are allowed.`)
  const ids = new Set<string>()
  const names = new Set<string>()
  const out: SelectOption[] = []
  for (const item of raw as unknown[]) {
    if (!isRecord(item)) return bad('Each option must be an object.')
    const { id, name, color } = item
    if (typeof id !== 'string' || !ID.test(id)) return bad('Each option needs a valid id.')
    if (typeof name !== 'string' || name.trim() === '' || name.length > 100 || name.includes(','))
      return bad('Option names are 1 to 100 characters and cannot contain a comma.')
    if (typeof color !== 'string' || !(COLORS as readonly string[]).includes(color)) return bad('Unknown option color.')
    if (ids.has(id)) return bad(`Duplicate option id "${id}".`)
    if (names.has(name.toLowerCase())) return bad(`Duplicate option name "${name}".`)
    ids.add(id)
    names.add(name.toLowerCase())
    out.push({ id, name, color: color as Color })
  }
  return good(out)
}

export const DEFAULT_STATUS_OPTIONS: readonly SelectOption[] = [
  { id: 'not-started', name: 'Not started', color: 'default' },
  { id: 'in-progress', name: 'In progress', color: 'blue' },
  { id: 'done', name: 'Done', color: 'green' },
]
export const DEFAULT_STATUS_GROUPS: readonly StatusGroup[] = [
  { id: 'todo', name: 'To-do', color: 'default', optionIds: ['not-started'] },
  { id: 'in_progress', name: 'In progress', color: 'blue', optionIds: ['in-progress'] },
  { id: 'complete', name: 'Complete', color: 'green', optionIds: ['done'] },
]

function parseStatusConfig(raw: unknown): Parsed<PropertyConfigs['status']> {
  if (raw === undefined) return good({ options: DEFAULT_STATUS_OPTIONS, groups: DEFAULT_STATUS_GROUPS })
  if (!isRecord(raw)) return bad('Status settings must be an object.')
  const options = parseOptions(raw.options)
  if (!options.ok) return options
  if (!Array.isArray(raw.groups)) return bad('Status groups must be a list.')
  const groups: StatusGroup[] = []
  const seen = new Set<string>()
  const optionIds = new Set(options.value.map((o) => o.id))
  for (const g of raw.groups as unknown[]) {
    if (!isRecord(g) || typeof g.id !== 'string' || !ID.test(g.id) || typeof g.name !== 'string' || g.name === '')
      return bad('Each status group needs an id and a name.')
    if (typeof g.color !== 'string' || !(COLORS as readonly string[]).includes(g.color))
      return bad('Unknown group color.')
    if (!Array.isArray(g.optionIds) || !g.optionIds.every((x): x is string => typeof x === 'string'))
      return bad('Group optionIds must be a list of ids.')
    for (const id of g.optionIds as string[]) {
      if (!optionIds.has(id)) return bad(`Group "${g.name}" lists unknown option "${id}".`)
      if (seen.has(id)) return bad(`Option "${id}" is in more than one group.`)
      seen.add(id)
    }
    groups.push({ id: g.id, name: g.name, color: g.color as Color, optionIds: g.optionIds as string[] })
  }
  if (new Set(groups.map((g) => g.id)).size !== groups.length) return bad('Duplicate status group id.')
  if (seen.size !== optionIds.size) return bad('Every status option must belong to exactly one group.')
  const showAs = raw.showAs
  if (showAs !== undefined && (typeof showAs !== 'string' || !(STATUS_SHOW_AS as readonly string[]).includes(showAs)))
    return bad('Unknown status display.')
  return good({
    options: options.value,
    groups,
    ...(showAs !== undefined ? { showAs: showAs as StatusShowAs } : {}),
  })
}

function parseDate(raw: unknown): Parsed<DateValue | null> {
  if (raw === null) return good(null)
  if (!isRecord(raw)) return bad('A date is an object with a start, or null.')
  const { start, end, timeZone, reminder } = raw
  if (typeof start !== 'string' || !isIsoDate(start)) return bad('The start must be an ISO date or date-time.')
  const out: { start: string; end?: string; timeZone?: string; reminder?: number } = { start }
  if (end !== undefined) {
    if (typeof end !== 'string' || !isIsoDate(end)) return bad('The end must be an ISO date or date-time.')
    if (end.length !== start.length && (end.length === 10 || start.length === 10))
      return bad('Start and end must both be dates or both be date-times.')
    if (end < start) return bad('The end cannot be before the start.')
    out.end = end
  }
  if (timeZone !== undefined) {
    if (typeof timeZone !== 'string' || timeZone.length > 64) return bad('Invalid time zone.')
    try {
      new Intl.DateTimeFormat('en', { timeZone })
    } catch {
      return bad('Unknown time zone.')
    }
    out.timeZone = timeZone
  }
  if (reminder !== undefined) {
    if (typeof reminder !== 'number' || !Number.isInteger(reminder) || reminder < 0 || reminder > 60 * 24 * 366)
      return bad('A reminder is a whole number of minutes before the start.')
    out.reminder = reminder
  }
  return good(out)
}

function parseFiles(raw: unknown): Parsed<readonly FileValue[]> {
  if (!Array.isArray(raw)) return bad('Files must be a list.')
  if (raw.length > 100) return bad('At most 100 files per property.')
  const out: FileValue[] = []
  for (const item of raw as unknown[]) {
    if (!isRecord(item) || typeof item.name !== 'string' || item.name === '' || item.name.length > 300)
      return bad('Each file needs a name.')
    let type: string | undefined
    if (item.type !== undefined) {
      if (typeof item.type !== 'string' || item.type.length > 120) return bad('Invalid file type.')
      if (item.type !== '') type = item.type
    }
    const { blobId, url } = item
    if ((blobId === undefined) === (url === undefined)) return bad('Each file has either a blobId or a url.')
    if (blobId !== undefined) {
      if (typeof blobId !== 'string' || !ID.test(blobId)) return bad('Invalid blobId.')
      out.push({ name: item.name, blobId, ...(type ? { type } : {}) })
    } else {
      if (typeof url !== 'string') return bad('Invalid url.')
      if (isSafeMediaDataUrl(url)) {
        if (url.length > MAX_INLINE_FILE_URL) return bad('Inline file exceeds the size limit.')
        out.push({ name: item.name, url, ...(type ? { type } : {}) })
      } else {
        if (url.length > 2_000) return bad('Invalid url.')
        const scheme = schemeOf(url)
        if (scheme !== 'http' && scheme !== 'https')
          return bad('A file link must be http(s) or a safe raster/audio/video/PDF data URL.')
        out.push({ name: item.name, url, ...(type ? { type } : {}) })
      }
    }
  }
  return good(out)
}

const select = (type: 'select' | 'multi_select' | 'status') => {
  const parseConfig =
    type === 'status'
      ? parseStatusConfig
      : (raw: unknown): Parsed<{ readonly options: readonly SelectOption[] }> => {
          if (raw === undefined) return good({ options: [] })
          if (!isRecord(raw)) return bad('Settings must be an object.')
          const options = parseOptions(raw.options)
          return options.ok ? good({ options: options.value }) : options
        }
  return parseConfig
}

const TITLE = simple('title', 'Title', {
  parseValue: stringValue(MAX_TITLE, 'A title'),
  isEmpty: textEmpty,
})

const defs: { [K in PropertyType]: PropertyTypeDef<K> } = {
  title: TITLE,
  text: simple('text', 'Text', { parseValue: stringValue(MAX_TEXT, 'Text'), isEmpty: textEmpty }),
  number: {
    type: 'number',
    label: 'Number',
    computed: false,
    readOnly: false,
    defaultConfig: () => ({ format: 'number', showAs: 'number', divideBy: 100 }),
    parseConfig(raw) {
      if (raw === undefined) return good({ format: 'number', showAs: 'number', divideBy: 100 })
      if (!isRecord(raw)) return bad('Number settings must be an object.')
      const format = raw.format ?? 'number'
      const showAs = raw.showAs ?? 'number'
      const divideBy = raw.divideBy ?? 100
      if (typeof format !== 'string' || !(NUMBER_FORMATS as readonly string[]).includes(format))
        return bad('Unknown number format.')
      if (typeof showAs !== 'string' || !(SHOW_AS as readonly string[]).includes(showAs)) return bad('Unknown display.')
      if (typeof divideBy !== 'number' || !Number.isFinite(divideBy) || divideBy <= 0)
        return bad('divideBy must be above zero.')
      if (
        raw.color !== undefined &&
        (typeof raw.color !== 'string' || !(COLORS as readonly string[]).includes(raw.color))
      )
        return bad('Unknown bar color.')
      if (raw.showNumber !== undefined && typeof raw.showNumber !== 'boolean')
        return bad('showNumber must be a boolean.')
      return good({
        format: format as NumberFormat,
        showAs: showAs as NumberShowAs,
        divideBy,
        ...(raw.color !== undefined ? { color: raw.color as Color } : {}),
        ...(raw.showNumber !== undefined ? { showNumber: raw.showNumber } : {}),
      })
    },
    parseValue: (raw) =>
      raw === null || (typeof raw === 'number' && Number.isFinite(raw))
        ? good(raw as number | null)
        : bad('A number must be finite, or null.'),
    isEmpty: (v) => v === null || v === undefined,
  },
  select: {
    type: 'select',
    label: 'Select',
    computed: false,
    readOnly: false,
    defaultConfig: () => ({ options: [] }),
    parseConfig: select('select') as PropertyTypeDef<'select'>['parseConfig'],
    parseValue: (raw, config) =>
      raw === null || (typeof raw === 'string' && config.options.some((o) => o.id === raw))
        ? good(raw as string | null)
        : bad('That option does not exist on this property.'),
    isEmpty: (v) => v === null || v === undefined,
  },
  multi_select: {
    type: 'multi_select',
    label: 'Multi-select',
    computed: false,
    readOnly: false,
    defaultConfig: () => ({ options: [] }),
    parseConfig: select('multi_select') as PropertyTypeDef<'multi_select'>['parseConfig'],
    parseValue(raw, config) {
      if (!Array.isArray(raw) || !raw.every((x): x is string => typeof x === 'string'))
        return bad('Expected a list of option ids.')
      if (new Set(raw).size !== raw.length) return bad('An option can be picked once.')
      const known = new Set(config.options.map((o) => o.id))
      return raw.every((id) => known.has(id)) ? good(raw) : bad('One of those options does not exist on this property.')
    },
    isEmpty: (v) => v === undefined || v.length === 0,
  },
  status: {
    type: 'status',
    label: 'Status',
    computed: false,
    readOnly: false,
    defaultConfig: () => ({ options: DEFAULT_STATUS_OPTIONS, groups: DEFAULT_STATUS_GROUPS }),
    parseConfig: parseStatusConfig,
    parseValue: (raw, config) =>
      raw === null || (typeof raw === 'string' && config.options.some((o) => o.id === raw))
        ? good(raw as string | null)
        : bad('That status does not exist on this property.'),
    isEmpty: (v) => v === null || v === undefined,
  },
  date: {
    type: 'date',
    label: 'Date',
    computed: false,
    readOnly: false,
    defaultConfig: () => ({ includeTime: false }),
    parseConfig(raw) {
      if (raw === undefined) return good({ includeTime: false })
      if (!isRecord(raw) || (raw.includeTime !== undefined && typeof raw.includeTime !== 'boolean'))
        return bad('Date settings: includeTime is true or false.')
      if (
        raw.dateFormat !== undefined &&
        (typeof raw.dateFormat !== 'string' || !(DATE_FORMATS as readonly string[]).includes(raw.dateFormat))
      )
        return bad('Unknown date format.')
      if (raw.timeZone !== undefined) {
        if (typeof raw.timeZone !== 'string' || raw.timeZone.length > 64) return bad('Invalid time zone.')
        if (raw.timeZone.trim() !== '') {
          try {
            new Intl.DateTimeFormat('en', { timeZone: raw.timeZone })
          } catch {
            return bad('Unknown time zone.')
          }
        }
      }
      if (
        raw.reminder !== undefined &&
        (typeof raw.reminder !== 'string' || !(DATE_REMINDERS as readonly string[]).includes(raw.reminder))
      )
        return bad('Unknown date reminder.')
      return good({
        includeTime: raw.includeTime === true,
        ...(raw.dateFormat !== undefined ? { dateFormat: raw.dateFormat as DateFormatOption } : {}),
        ...(typeof raw.timeZone === 'string' && raw.timeZone.trim() !== '' ? { timeZone: raw.timeZone.trim() } : {}),
        ...(raw.reminder !== undefined ? { reminder: raw.reminder as DateReminderOption } : {}),
      })
    },
    parseValue: (raw) => parseDate(raw),
    isEmpty: (v) => v === null || v === undefined,
  },
  checkbox: simple('checkbox', 'Checkbox', {
    parseValue: (raw) => (typeof raw === 'boolean' ? good(raw) : bad('A checkbox is true or false.')),
    isEmpty: (v) => v !== true,
  }),
  place: simple('place', 'Place', {
    parseValue(raw) {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return bad('A place has a name.')
      const r = raw as Record<string, unknown>
      if (typeof r.name !== 'string' || r.name.length > 500) return bad('A place name is text up to 500 characters.')
      const out: { name: string; address?: string; lat?: number; lng?: number } = { name: r.name }
      if (r.address !== undefined) {
        if (typeof r.address !== 'string' || r.address.length > 1000)
          return bad('An address is text up to 1000 characters.')
        out.address = r.address
      }
      for (const k of ['lat', 'lng'] as const) {
        const v = r[k]
        if (v === undefined) continue
        const limit = k === 'lat' ? 90 : 180
        if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > limit)
          return bad('Coordinates are out of range.')
        out[k] = v
      }
      if ((out.lat === undefined) !== (out.lng === undefined))
        return bad('A place needs both latitude and longitude, or neither.')
      return good(out)
    },
    isEmpty: (v) => v === undefined || (v.name === '' && v.address === undefined && v.lat === undefined),
  }),
  url: simple('url', 'URL', {
    parseValue(raw) {
      const text = stringValue(2_000, 'A URL')(raw)
      if (!text.ok || text.value === '') return text
      const scheme = schemeOf(text.value)
      if (scheme !== null && !SAFE_SCHEMES.has(scheme)) return bad('That kind of link is not allowed.')
      return text
    },
    isEmpty: textEmpty,
  }),
  email: simple('email', 'Email', {
    parseValue(raw) {
      const text = stringValue(320, 'An email')(raw)
      if (!text.ok || text.value === '') return text
      return EMAIL.test(text.value) ? text : bad('That is not an email address.')
    },
    isEmpty: textEmpty,
  }),
  phone: simple('phone', 'Phone', {
    parseValue(raw) {
      const text = stringValue(40, 'A phone number')(raw)
      if (!text.ok || text.value === '') return text
      return PHONE.test(text.value) ? text : bad('That is not a phone number.')
    },
    isEmpty: textEmpty,
  }),
  files: simple('files', 'Files & media', {
    parseValue: parseFiles,
    isEmpty: (v) => v === undefined || v.length === 0,
  }),
  created_time: simple('created_time', 'Created time', {
    computed: true,
    readOnly: true,
    parseValue: () => bad('Created time is filled in automatically.'),
    isEmpty: () => false,
  }),
  last_edited_time: simple('last_edited_time', 'Last edited time', {
    computed: true,
    readOnly: true,
    parseValue: () => bad('Last edited time is filled in automatically.'),
    isEmpty: () => false,
  }),
  person: {
    type: 'person',
    label: 'Person',
    computed: false,
    readOnly: false,
    defaultConfig: () => ({ people: [] }),
    parseConfig(raw) {
      if (raw === undefined) return good({ people: [] })
      if (!isRecord(raw)) return bad('Settings must be an object.')
      const list = raw.people
      if (list === undefined) return good({ people: [] })
      if (!Array.isArray(list)) return bad('People must be a list.')
      const people: PersonValue[] = []
      for (const entry of list) {
        if (!isRecord(entry)) return bad('A person needs an id and a name.')
        const id = typeof entry.id === 'string' ? entry.id.trim() : ''
        const name = typeof entry.name === 'string' ? entry.name.trim() : ''
        if (!id || !name) return bad('A person needs an id and a name.')
        if (people.some((p) => p.id === id)) return bad('That person is already on this property.')
        let avatarUrl: string | undefined
        if (entry.avatarUrl !== undefined) {
          if (typeof entry.avatarUrl !== 'string') return bad('An avatar URL must be text.')
          const trimmed = entry.avatarUrl.trim()
          if (trimmed !== '') {
            if (trimmed.length > MAX_AVATAR_URL || !isSafeImageUrl(trimmed))
              return bad('An avatar URL must be http(s) or a safe raster image data URL.')
            avatarUrl = trimmed
          }
        }
        people.push({ id, name, ...(avatarUrl ? { avatarUrl } : {}) })
      }
      return people.length > 50 ? bad('That is more than 50 people.') : good({ people })
    },
    parseValue(raw, config) {
      if (!Array.isArray(raw)) return bad('Expected a list of people.')
      const picked: PersonValue[] = []
      for (const entry of raw) {
        if (!isRecord(entry)) return bad('A person needs an id and a name.')
        const id = typeof entry.id === 'string' ? entry.id : ''
        const known = config.people.find((p) => p.id === id)
        if (!known) return bad('That person is not on this property.')
        if (picked.some((p) => p.id === id)) return bad('A person can be picked once.')
        picked.push({ id: known.id, name: known.name, ...(known.avatarUrl ? { avatarUrl: known.avatarUrl } : {}) })
      }
      return good(picked)
    },
    isEmpty: (v) => v === undefined || v.length === 0,
  },
  created_by: simple('created_by', 'Created by', {
    computed: true,
    readOnly: true,
    parseValue: () => bad('Created by is filled in automatically.'),
    isEmpty: () => false,
  }),
  last_edited_by: simple('last_edited_by', 'Last edited by', {
    computed: true,
    readOnly: true,
    parseValue: () => bad('Last edited by is filled in automatically.'),
    isEmpty: () => false,
  }),
  unique_id: {
    type: 'unique_id',
    label: 'ID',
    computed: false,
    readOnly: true,
    defaultConfig: () => ({ prefix: '' }),
    parseConfig(raw) {
      if (raw === undefined) return good({ prefix: '' })
      if (!isRecord(raw) || (raw.prefix !== undefined && typeof raw.prefix !== 'string'))
        return bad('ID settings: prefix is text.')
      const prefix = (raw.prefix as string | undefined) ?? ''
      return /^[A-Za-z0-9_-]{0,12}$/.test(prefix)
        ? good({ prefix })
        : bad('A prefix is up to 12 letters, digits, - or _.')
    },
    parseValue: (raw) =>
      typeof raw === 'number' && Number.isInteger(raw) && raw > 0
        ? good(raw)
        : bad('An ID is a positive whole number.'),
    isEmpty: (v) => v === undefined,
  },
  formula: {
    type: 'formula',
    label: 'Formula',
    computed: true,
    readOnly: true,
    defaultConfig: () => ({ expression: '' }),
    parseConfig(raw) {
      if (raw === undefined) return good({ expression: '' })
      if (!isRecord(raw)) return bad('Formula settings are missing.')
      const expression = raw.expression ?? ''
      const resultType = raw.resultType
      if (typeof expression !== 'string') return bad('A formula is text.')
      if (resultType !== undefined && !(FORMULA_RESULT_TYPES as readonly unknown[]).includes(resultType))
        return bad('A formula result is text, number, checkbox or date.')
      if (expression.trim() !== '') {
        try {
          parseFormula(expression)
        } catch (error) {
          return bad(error instanceof Error ? error.message : 'The formula is not valid.')
        }
      }
      return good({
        expression,
        ...(resultType !== undefined ? { resultType: resultType as FormulaResultType } : {}),
      })
    },
    parseValue: () => bad('A formula is calculated.'),
    isEmpty: () => false,
  },
  relation: {
    type: 'relation',
    label: 'Relation',
    computed: false,
    readOnly: false,
    defaultConfig: () => ({ targetDatabaseId: '', reverseId: null, limitOne: false }),
    parseConfig(raw) {
      if (!isRecord(raw)) return bad('A relation needs a database to relate to.')
      const { targetDatabaseId, reverseId = null, limitOne = false } = raw
      if (typeof targetDatabaseId !== 'string' || !ID.test(targetDatabaseId))
        return bad('A relation needs a database to relate to.')
      if (reverseId !== null && (typeof reverseId !== 'string' || !ID.test(reverseId)))
        return bad('The other side of a relation is a property id or nothing.')
      if (typeof limitOne !== 'boolean') return bad('Limit to one is yes or no.')
      return good({ targetDatabaseId, reverseId, limitOne })
    },
    parseValue(raw, config) {
      if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string' || !ID.test(x)))
        return bad('A relation holds page ids.')
      const ids = [...new Set(raw as string[])]
      if (ids.length > 1000) return bad('A relation holds up to 1000 pages.')
      if (config.limitOne && ids.length > 1) return bad('This relation holds one page at most.')
      return good(ids)
    },
    isEmpty: (v) => v === undefined || v.length === 0,
  },
  rollup: {
    type: 'rollup',
    label: 'Rollup',
    computed: true,
    readOnly: true,
    defaultConfig: () => ({ relation: '', property: '', calculation: 'count' }),
    parseConfig(raw) {
      if (!isRecord(raw)) return bad('A rollup needs a relation and a property.')
      const { relation, property, calculation = 'count' } = raw
      if (typeof relation !== 'string' || !ID.test(relation)) return bad('A rollup needs a relation.')
      if (typeof property !== 'string' || !ID.test(property)) return bad('A rollup needs a property to summarize.')
      if (calculation !== 'show_original' && !(CALCULATIONS as readonly unknown[]).includes(calculation))
        return bad('Unknown rollup calculation.')
      return good({ relation, property, calculation: calculation as RollupCalculation })
    },
    parseValue: () => bad('A rollup is calculated.'),
    isEmpty: () => false,
  },
  button: {
    type: 'button',
    label: 'Button',
    computed: false,
    readOnly: false,
    defaultConfig: () => ({ action: [] }),
    parseConfig(raw) {
      if (raw === undefined) return good({ action: [] })
      if (!isRecord(raw)) return bad('Button settings must be an object.')
      if (raw.label !== undefined && typeof raw.label !== 'string') return bad('A button label is text.')
      if (raw.confirm !== undefined && typeof raw.confirm !== 'string') return bad('A confirmation is text.')
      const label = (raw.label as string | undefined)?.trim() ?? ''
      const confirm = (raw.confirm as string | undefined)?.trim() ?? ''
      return good({
        action: parseActionSteps(raw.action),
        ...(label !== '' ? { label } : {}),
        ...(confirm !== '' ? { confirm } : {}),
      })
    },
    parseValue: (raw) => (raw === null || raw === undefined ? good(null) : bad('A button holds no value.')),
    isEmpty: () => true,
  },
  verification: simple('verification', 'Verification', {
    parseValue(raw): Parsed<VerificationValue | null> {
      if (raw === null) return good(null)
      if (!isRecord(raw)) return bad('Verification must be an object or null.')
      const state = raw.state
      if (state !== 'verified' && state !== 'unverified')
        return bad('Verification state must be "verified" or "unverified".')
      let owner: PersonValue | null | undefined
      if (raw.owner !== undefined && raw.owner !== null) {
        if (!isRecord(raw.owner)) return bad('Verification owner must be a person.')
        const id = typeof raw.owner.id === 'string' ? raw.owner.id.trim() : ''
        const name = typeof raw.owner.name === 'string' ? raw.owner.name.trim() : ''
        if (!id || !name) return bad('Verification owner needs an id and a name.')
        let avatarUrl: string | undefined
        if (raw.owner.avatarUrl !== undefined) {
          if (typeof raw.owner.avatarUrl !== 'string') return bad('An avatar URL must be text.')
          const trimmed = raw.owner.avatarUrl.trim()
          if (trimmed !== '') {
            if (trimmed.length > MAX_AVATAR_URL || !isSafeImageUrl(trimmed))
              return bad('An avatar URL must be http(s) or a safe raster image data URL.')
            avatarUrl = trimmed
          }
        }
        owner = { id, name, ...(avatarUrl ? { avatarUrl } : {}) }
      } else if (raw.owner === null) {
        owner = null
      }
      let verifiedAt: string | null | undefined
      if (raw.verifiedAt !== undefined && raw.verifiedAt !== null) {
        if (typeof raw.verifiedAt !== 'string' || !isIsoDate(raw.verifiedAt))
          return bad('verifiedAt must be an ISO date or date-time.')
        verifiedAt = raw.verifiedAt
      } else if (raw.verifiedAt === null) {
        verifiedAt = null
      }
      let expiresAt: string | null | undefined
      if (raw.expiresAt !== undefined && raw.expiresAt !== null) {
        if (typeof raw.expiresAt !== 'string' || !isIsoDate(raw.expiresAt))
          return bad('expiresAt must be an ISO date or date-time.')
        expiresAt = raw.expiresAt
      } else if (raw.expiresAt === null) {
        expiresAt = null
      }
      return good({
        state,
        ...(owner !== undefined ? { owner } : {}),
        ...(verifiedAt !== undefined ? { verifiedAt } : {}),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
      })
    },
    isEmpty: (v) => v === null || v === undefined,
  }),
}

export type AnyPropertyTypeDef = { [K in PropertyType]: PropertyTypeDef<K> }[PropertyType]

export const isPropertyType = (value: unknown): value is PropertyType =>
  typeof value === 'string' && (PROPERTY_TYPES as readonly string[]).includes(value)

/** The definition for a type name. */
export function propertyType<T extends PropertyType>(type: T): PropertyTypeDef<T> {
  return defs[type] as unknown as PropertyTypeDef<T>
}

/** Text shown for a stored unique id: prefix, a dash, the number (`TASK-12`), or just the number. */
export const formatUniqueId = (prefix: string, n: number): string =>
  prefix === '' ? String(n) : `${prefix}-${String(n)}`
