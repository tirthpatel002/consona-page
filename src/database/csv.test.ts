import { describe, expect, it } from 'vitest'
import { exportCsv, importCsv, parseCsv } from './csv'
import type { StoredRow } from './types'

describe('csv', () => {
  it('parses quotes, embedded newlines and CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\n"l1\nl2",z\n\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'he said "hi"'],
      ['l1\nl2', 'z'],
    ])
  })
  it('strips a BOM and keeps empty trailing fields', () => {
    expect(parseCsv('\uFEFFa,b\n1,')).toEqual([
      ['a', 'b'],
      ['1', ''],
    ])
  })
  it('imports into a schema and exports the same data back', () => {
    const src = 'Name,Notes\r\nOne,"a, b"\r\nTwo,\r\n'
    const { schema, rows } = importCsv(src, 'T')
    expect(schema.properties.map((p) => p.name)).toEqual(['Name', 'Notes'])
    expect(rows).toHaveLength(2)
    const stored: StoredRow[] = rows.map((values, i) => ({
      id: `r${i}`,
      databaseId: 'd',
      values,
      revision: 1,
      seq: i,
      createdAt: 0,
      updatedAt: 0,
    }))
    expect(exportCsv(schema, stored)).toBe(src)
  })
  it('dedupes and fills blank headers', () => {
    const { schema } = importCsv('a,a,\n1,2,3')
    expect(schema.properties.map((p) => p.name)).toEqual(['a', 'a 2', 'Column 3'])
  })
})
