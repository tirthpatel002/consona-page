import { isHttpUrl, isIsoDate } from './properties'
import { cellValue } from './query'
import { makeProperty, newDatabaseSchema, newId, valueToText } from './schema'
import {
  COLORS,
  type DatabaseSchema,
  type DateValue,
  type FileValue,
  type NumberFormat,
  type Property,
  type PropertyValue,
  type SelectOption,
  type StoredRow,
} from './types'
import type { DatabaseStep } from './engine'

const needsQuotes = /[",\r\n]/

function cell(text: string): string {
  return needsQuotes.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

interface Column {
  readonly id: string
  readonly name: string
  readonly text: (row: StoredRow) => string
}

/**
 * What one property exports as. Most properties are one column of plain text; a date is two columns of ISO
 * dates, because a range written as "2027-01-18 → 2027-01-28" is a rendered string a spreadsheet cannot read;
 * a file is its URL, because a bare file name moves nothing; and a button is an action with no stored value.
 */
function columns(schema: DatabaseSchema): Column[] {
  const out: Column[] = []
  for (const property of schema.properties) {
    if (property.type === 'date') {
      out.push({
        id: property.id,
        name: `${property.name} start`,
        text: (row) => (cellValue(property, row) as DateValue | null | undefined)?.start ?? '',
      })
      out.push({
        id: property.id,
        name: `${property.name} end`,
        text: (row) => (cellValue(property, row) as DateValue | null | undefined)?.end ?? '',
      })
      continue
    }
    if (property.type === 'files') {
      out.push({
        id: property.id,
        name: property.name,
        text: (row) =>
          (cellValue(property, row) as readonly FileValue[] | undefined)
            ?.map((f) => f.url ?? '')
            .filter(Boolean)
            .join(', ') ?? '',
      })
      continue
    }
    if (property.type === 'button') {
      out.push({ id: property.id, name: property.name, text: () => '' })
      continue
    }
    out.push({ id: property.id, name: property.name, text: (row) => valueToText(property, cellValue(property, row)) })
  }
  return out
}

/**
 * Export rows as RFC 4180 CSV: a header of column names, then one line per row in the given order.
 * Values use their plain-text rendering, so select and relation values export as names, not ids.
 */
export function exportCsv(schema: DatabaseSchema, rows: readonly StoredRow[]): string {
  const cols = columns(schema)
  const header = cols.map((c) => cell(c.name)).join(',')
  const lines = rows.map((row) => cols.map((c) => cell(c.text(row))).join(','))
  return [header, ...lines].join('\r\n') + '\r\n'
}

/** Parse RFC 4180 CSV (quoted fields, doubled quotes, CRLF or LF, embedded newlines). Blank lines are skipped. */
export function parseCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input
  const records: string[][] = []
  let record: string[] = []
  let field = ''
  let quoted = false
  const endRecord = (): void => {
    record.push(field)
    field = ''
    if (!(record.length === 1 && record[0] === '')) records.push(record)
    record = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      record.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      endRecord()
    } else field += ch
  }
  if (field !== '' || record.length > 0) endRecord()
  return records
}

export interface CsvImport {
  readonly schema: DatabaseSchema
  /** Row values keyed by property id, ready for the engine to insert. */
  readonly rows: readonly Record<string, PropertyValue>[]
}

const CSV_EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/
const CSV_BOOL = /^(true|false|yes|no)$/i
const CSV_TRUE = /^(true|yes|1|checked|x)$/i
const SELECT_PALETTE = COLORS.filter((c) => c !== 'default')

function parseNumericSample(raw: string): { value: number; format: NumberFormat } | null {
  const s = raw.trim()
  if (s === '') return null
  let format: NumberFormat = 'number'
  let cleaned = s
  if (cleaned.endsWith('%')) {
    format = 'percent'
    cleaned = cleaned.slice(0, -1).trim()
  } else if (cleaned.startsWith('$')) {
    format = 'dollar'
    cleaned = cleaned.slice(1).trim()
  } else if (cleaned.startsWith('€')) {
    format = 'euro'
    cleaned = cleaned.slice(1).trim()
  } else if (cleaned.startsWith('£')) {
    format = 'pound'
    cleaned = cleaned.slice(1).trim()
  } else if (cleaned.startsWith('¥')) {
    format = 'yen'
    cleaned = cleaned.slice(1).trim()
  } else if (cleaned.startsWith('₹')) {
    format = 'rupee'
    cleaned = cleaned.slice(1).trim()
  }
  if (cleaned.includes(',') && format === 'number') format = 'number_with_commas'
  cleaned = cleaned.replace(/,/g, '')
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? { value: n, format } : null
}

function inferColumn(
  name: string,
  samples: readonly string[],
): {
  property: Property
  parse: (raw: string) => PropertyValue | undefined
} {
  const nonEmpty = samples.map((s) => s.trim()).filter(Boolean)
  if (nonEmpty.length === 0) {
    return { property: makeProperty(name, 'text'), parse: (raw) => (raw !== '' ? raw : undefined) }
  }
  if (nonEmpty.every((v) => CSV_BOOL.test(v))) {
    return {
      property: makeProperty(name, 'checkbox'),
      parse: (raw) => (raw.trim() !== '' ? CSV_TRUE.test(raw.trim()) : undefined),
    }
  }
  const nums = nonEmpty.map(parseNumericSample)
  if (nums.every((n) => n !== null)) {
    const firstFmt = nums.find((n) => n && n.format !== 'number')?.format ?? 'number'
    return {
      property: makeProperty(name, 'number', { format: firstFmt, showAs: 'number', divideBy: 100 }),
      parse: (raw) => parseNumericSample(raw)?.value,
    }
  }
  if (nonEmpty.every((v) => isIsoDate(v))) {
    const includeTime = nonEmpty.some((v) => v.length > 10)
    return {
      property: makeProperty(name, 'date', { includeTime }),
      parse: (raw) => {
        const t = raw.trim()
        return t !== '' && isIsoDate(t) ? ({ start: t } as DateValue) : undefined
      },
    }
  }
  if (nonEmpty.every((v) => isHttpUrl(v))) {
    return {
      property: makeProperty(name, 'url'),
      parse: (raw) => {
        const t = raw.trim()
        return t !== '' && isHttpUrl(t) ? t : undefined
      },
    }
  }
  if (nonEmpty.every((v) => CSV_EMAIL.test(v))) {
    return {
      property: makeProperty(name, 'email'),
      parse: (raw) => {
        const t = raw.trim()
        return t !== '' && CSV_EMAIL.test(t) ? t : undefined
      },
    }
  }
  const uniqueMap = new Map<string, string>()
  for (const v of nonEmpty) {
    const key = v.toLowerCase()
    if (!uniqueMap.has(key)) uniqueMap.set(key, v)
  }
  const canBeSelect =
    nonEmpty.length >= 2 &&
    uniqueMap.size >= 1 &&
    uniqueMap.size <= 15 &&
    uniqueMap.size < nonEmpty.length &&
    nonEmpty.every((v) => !v.includes(',') && v.length <= 60)
  if (canBeSelect) {
    const options: SelectOption[] = [...uniqueMap.values()].map((optName, idx) => ({
      id: newId('opt'),
      name: optName,
      color: SELECT_PALETTE[idx % SELECT_PALETTE.length] ?? 'blue',
    }))
    const byLower = new Map(options.map((o) => [o.name.toLowerCase(), o.id]))
    return {
      property: makeProperty(name, 'select', { options }),
      parse: (raw) => {
        const t = raw.trim().toLowerCase()
        return t ? byLower.get(t) : undefined
      },
    }
  }
  return { property: makeProperty(name, 'text'), parse: (raw) => (raw !== '' ? raw : undefined) }
}

/**
 * Turn CSV into a new database schema plus rows. The first column becomes the title property; remaining columns
 * infer their type (`number`, `checkbox`, `date`, `url`, `email`, `select`, `text`) from non-empty cell samples.
 */
export function importCsv(
  input: string,
  title = 'Imported',
  options: { readonly inferTypes?: boolean } = {},
): CsvImport {
  const [header, ...body] = parseCsv(input)
  const schema = newDatabaseSchema(title)
  if (!header || header.length === 0) return { schema, rows: [] }
  const titleProp = schema.properties[0]
  if (!titleProp) return { schema, rows: [] }
  const used = new Set<string>()
  const names = header.map((raw, i) => {
    const base = raw.trim() || (i === 0 ? 'Name' : `Column ${i + 1}`)
    let name = base
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`
    used.add(name.toLowerCase())
    return name
  })
  const infer = options.inferTypes !== false
  const cols = names.map((name, i) => {
    if (i === 0) {
      return {
        property: { ...titleProp, name },
        parse: (raw: string): PropertyValue | undefined => (raw !== '' ? raw : undefined),
      }
    }
    if (!infer) {
      return {
        property: makeProperty(name, 'text'),
        parse: (raw: string): PropertyValue | undefined => (raw !== '' ? raw : undefined),
      }
    }
    const samples = body.map((r) => r[i] ?? '')
    return inferColumn(name, samples)
  })
  const rows = body.map((fields) => {
    const values: Record<string, PropertyValue> = {}
    cols.forEach((col, i) => {
      const parsed = col.parse(fields[i] ?? '')
      if (parsed !== undefined) values[col.property.id] = parsed
    })
    return values
  })
  return { schema: { ...schema, properties: cols.map((c) => c.property) }, rows }
}

/**
 * Builds engine edit steps to append rows from a CSV string into an existing database schema.
 * Matches headers to existing properties by name (case-insensitive) and creates inferred columns for unmatched headers.
 */
export function mapCsvRowsToSchema(
  input: string,
  schema: DatabaseSchema,
): { readonly steps: readonly DatabaseStep[]; readonly rowCount: number; readonly addedColumns: readonly string[] } {
  const [header, ...body] = parseCsv(input)
  if (!header || header.length === 0 || body.length === 0) return { steps: [], rowCount: 0, addedColumns: [] }
  const steps: DatabaseStep[] = []
  const addedColumns: string[] = []
  const byName = new Map(schema.properties.map((p) => [p.name.trim().toLowerCase(), p]))
  const titleProp = schema.properties.find((p) => p.type === 'title')
  const optionAdditions = new Map<string, SelectOption[]>()

  interface MappedCol {
    readonly index: number
    readonly id: string
    readonly type: Property['type']
    readonly options?: SelectOption[]
    readonly parse?: (raw: string) => PropertyValue | undefined
  }
  const mapped: MappedCol[] = []
  const usedNames = new Set(schema.properties.map((p) => p.name.trim().toLowerCase()))

  header.forEach((rawHeader, index) => {
    const trimmed = rawHeader.trim()
    const key = trimmed.toLowerCase()
    const existing = byName.get(key) ?? (index === 0 ? titleProp : undefined)
    if (existing) {
      if (
        existing.type === 'created_time' ||
        existing.type === 'last_edited_time' ||
        existing.type === 'created_by' ||
        existing.type === 'last_edited_by' ||
        existing.type === 'unique_id' ||
        existing.type === 'formula' ||
        existing.type === 'rollup' ||
        existing.type === 'button' ||
        existing.type === 'relation'
      ) {
        return
      }
      const opts =
        existing.type === 'select' || existing.type === 'multi_select' || existing.type === 'status'
          ? [...existing.config.options]
          : undefined
      if (opts) optionAdditions.set(existing.id, opts)
      mapped.push({ index, id: existing.id, type: existing.type, ...(opts ? { options: opts } : {}) })
      return
    }
    const base = trimmed || `Column ${String(index + 1)}`
    let name = base
    for (let n = 2; usedNames.has(name.toLowerCase()); n++) name = `${base} ${String(n)}`
    usedNames.add(name.toLowerCase())
    const inferred = inferColumn(
      name,
      body.map((r) => r[index] ?? ''),
    )
    steps.push({
      op: 'addProperty',
      id: inferred.property.id,
      name: inferred.property.name,
      type: inferred.property.type,
      config: inferred.property.config as Record<string, unknown>,
    })
    addedColumns.push(inferred.property.name)
    mapped.push({ index, id: inferred.property.id, type: inferred.property.type, parse: inferred.parse })
  })

  const rowValuesList: Record<string, unknown>[] = []
  for (const fields of body) {
    const values: Record<string, unknown> = {}
    for (const col of mapped) {
      const raw = (fields[col.index] ?? '').trim()
      if (!raw) continue
      if (col.parse) {
        const parsed = col.parse(fields[col.index] ?? '')
        if (parsed !== undefined) values[col.id] = parsed
        continue
      }
      switch (col.type) {
        case 'title':
        case 'text':
        case 'phone':
          values[col.id] = fields[col.index] ?? ''
          break
        case 'url':
          if (isHttpUrl(raw)) values[col.id] = raw
          break
        case 'email':
          if (CSV_EMAIL.test(raw)) values[col.id] = raw
          break
        case 'number': {
          const parsed = parseNumericSample(raw)
          if (parsed) values[col.id] = parsed.value
          break
        }
        case 'checkbox':
          values[col.id] = CSV_TRUE.test(raw)
          break
        case 'date':
          if (isIsoDate(raw)) values[col.id] = { start: raw }
          break
        case 'place':
          values[col.id] = { name: raw }
          break
        case 'select':
        case 'status': {
          const opts = optionAdditions.get(col.id) ?? []
          let opt = opts.find((o) => o.name.toLowerCase() === raw.toLowerCase())
          if (!opt && !raw.includes(',')) {
            opt = {
              id: newId('opt'),
              name: raw.slice(0, 100),
              color: SELECT_PALETTE[opts.length % SELECT_PALETTE.length] ?? 'blue',
            }
            opts.push(opt)
            optionAdditions.set(col.id, opts)
          }
          if (opt) values[col.id] = opt.id
          break
        }
        case 'multi_select': {
          const opts = optionAdditions.get(col.id) ?? []
          const parts = raw
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean)
          const ids: string[] = []
          for (const part of parts) {
            let opt = opts.find((o) => o.name.toLowerCase() === part.toLowerCase())
            if (!opt) {
              opt = {
                id: newId('opt'),
                name: part.slice(0, 100),
                color: SELECT_PALETTE[opts.length % SELECT_PALETTE.length] ?? 'blue',
              }
              opts.push(opt)
              optionAdditions.set(col.id, opts)
            }
            if (!ids.includes(opt.id)) ids.push(opt.id)
          }
          if (ids.length > 0) values[col.id] = ids
          break
        }
        default:
          break
      }
    }
    if (Object.keys(values).length > 0) rowValuesList.push(values)
  }

  // Emit config updates for any existing select/multi_select/status properties that gained options.
  for (const [propId, opts] of optionAdditions) {
    const existing = schema.properties.find((p) => p.id === propId)
    if (!existing) continue
    if (existing.type === 'select' || existing.type === 'multi_select') {
      if (opts.length > existing.config.options.length) {
        steps.push({ op: 'setPropertyConfig', id: propId, config: { options: opts } })
      }
    } else if (existing.type === 'status') {
      if (opts.length > existing.config.options.length) {
        const addedIds = opts.slice(existing.config.options.length).map((o) => o.id)
        const groups = existing.config.groups.map((g, idx) =>
          idx === 0 ? { ...g, optionIds: [...g.optionIds, ...addedIds] } : g,
        )
        steps.push({ op: 'setPropertyConfig', id: propId, config: { ...existing.config, options: opts, groups } })
      }
    }
  }

  for (const values of rowValuesList) {
    steps.push({ op: 'addRow', values })
  }
  return { steps, rowCount: rowValuesList.length, addedColumns }
}
