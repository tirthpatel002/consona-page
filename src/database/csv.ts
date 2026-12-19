import { cellValue } from './query'
import { makeProperty, newDatabaseSchema, valueToText } from './schema'
import type { DatabaseSchema, DateValue, FileValue, PropertyValue, StoredRow } from './types'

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

/**
 * Turn CSV into a new database schema plus rows. The first column becomes the title property and the rest
 * become text properties; empty headers get "Column N". Users convert types afterwards.
 */
export function importCsv(input: string, title = 'Imported'): CsvImport {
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
  const props = names.map((name, i) => (i === 0 ? { ...titleProp, name } : makeProperty(name, 'text')))
  const rows = body.map((fields) => {
    const values: Record<string, PropertyValue> = {}
    props.forEach((p, i) => {
      const v = fields[i] ?? ''
      if (v !== '') values[p.id] = v
    })
    return values
  })
  return { schema: { ...schema, properties: props }, rows }
}
