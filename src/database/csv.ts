import { makeProperty, newDatabaseSchema, valueToText } from './schema'
import type { DatabaseSchema, PropertyValue, StoredRow } from './types'

const needsQuotes = /[",\r\n]/

function cell(text: string): string {
  return needsQuotes.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * Export rows as RFC 4180 CSV: a header of property names, then one line per row in the given order.
 * Values use their plain-text rendering, so select and relation values export as names, not ids.
 */
export function exportCsv(schema: DatabaseSchema, rows: readonly StoredRow[]): string {
  const header = schema.properties.map((p) => cell(p.name)).join(',')
  const lines = rows.map((row) => schema.properties.map((p) => cell(valueToText(p, row.values[p.id]))).join(','))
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
