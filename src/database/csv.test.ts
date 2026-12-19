import { describe, expect, it } from 'vitest'
import { exportCsv, importCsv, parseCsv } from './csv'
import type { StoredRow } from './types'
import { makeProperty, newDatabaseSchema } from './schema'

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

  it('writes relation and person values as names, whichever shape the row stores', () => {
    const schema = newDatabaseSchema('T')
    const title = schema.properties[0]
    const relation = makeProperty('Hires', 'relation', {
      targetDatabaseId: 'db_people',
      reverseId: null,
      limitOne: false,
    })
    const person = makeProperty('People', 'person', { people: [] })
    const withProps = { ...schema, properties: [title, relation, person] }
    const rows: StoredRow[] = [
      {
        id: 'r1',
        values: {
          [title.id]: 'One',
          [relation.id]: 'Nadia Rahman, Ivy Chen',
          [person.id]: [{ id: 'pp_1', name: 'Sara Okonjo' }],
        },
      },
      { id: 'r2', values: { [title.id]: 'Two', [relation.id]: ['Marcus Bell'], [person.id]: [] } },
    ] as unknown as StoredRow[]
    const lines = exportCsv(withProps, rows).trim().split('\r\n')
    expect(lines[0]).toBe('Name,Hires,People')
    expect(lines[1]).toBe('One,"Nadia Rahman, Ivy Chen",Sara Okonjo')
    expect(lines[2]).toBe('Two,Marcus Bell,')
  })

  it('writes a date range as two ISO columns and a file as its URL', () => {
    const schema = newDatabaseSchema('T')
    const title = schema.properties[0]
    const date = makeProperty('Target date', 'date', { includeTime: false })
    const cover = makeProperty('Cover', 'files', {})
    const act = makeProperty('Approve', 'button', {})
    const withProps = { ...schema, properties: [title, date, cover, act] }
    const rows: StoredRow[] = [
      {
        id: 'r1',
        values: {
          [title.id]: 'One',
          [date.id]: { start: '2027-01-18', end: '2027-01-28' },
          [cover.id]: [{ name: 'cover.jpg', url: 'https://cdn.example.com/cover.jpg' }],
          [act.id]: null,
        },
      },
      {
        id: 'r2',
        values: { [title.id]: 'Two', [date.id]: { start: '2027-03-08' }, [cover.id]: [], [act.id]: null },
      },
    ] as unknown as StoredRow[]
    const lines = exportCsv(withProps, rows).trim().split('\r\n')
    expect(lines[0]).toBe('Name,Target date start,Target date end,Cover,Approve')
    expect(lines[1]).toBe('One,2027-01-18,2027-01-28,https://cdn.example.com/cover.jpg,')
    expect(lines[2]).toBe('Two,2027-03-08,,,')
  })

  it('round-trips a cell with a newline and a cell with a quote', () => {
    const schema = newDatabaseSchema('T')
    const title = schema.properties[0]
    const notes = makeProperty('Notes', 'text', {})
    const withProps = { ...schema, properties: [title, notes] }
    const rows: StoredRow[] = [
      {
        id: 'r1',
        values: { [title.id]: 'Line one\nline two', [notes.id]: 'He said "stop", twice' },
      } as unknown as StoredRow,
    ]
    const text = exportCsv(withProps, rows)
    expect(text).toBe('Name,Notes\r\n"Line one\nline two","He said ""stop"", twice"\r\n')
    const back = parseCsv(text)
    expect(back[1]).toEqual(['Line one\nline two', 'He said "stop", twice'])
  })
})
