import { describe, expect, it } from 'vitest'
import { newDatabaseSchema, makeProperty } from '../schema'
import type { DatabaseSchema, Property, StoredRow, View } from '../types'
import {
  cardPropertyChoices,
  colorsFor,
  columnsFor,
  conditionsToFilter,
  defaultColumnWidth,
  flatConditions,
  formatNumber,
  moveColumn,
  moveTarget,
  progressOf,
  searchRows,
  setColumnVisible,
  setColumnWidth,
  toggleCardProperty,
} from './model'

function fixture() {
  const base = newDatabaseSchema('T')
  const title = base.properties[0]
  if (!title) throw new Error('no title')
  const points = makeProperty('Points', 'number', undefined, 'pts')
  const state = makeProperty(
    'State',
    'select',
    {
      options: [
        { id: 'a', name: 'Open', color: 'blue' },
        { id: 'b', name: 'Shut', color: 'gray' },
      ],
    },
    'st',
  )
  const schema: DatabaseSchema = { ...base, properties: [title, points, state] }
  const row = (id: string, t: string, p: number, s: string): StoredRow => ({
    id,
    databaseId: 'd',
    values: { [title.id]: t, pts: p, st: s },
    revision: 1,
    seq: 1,
    createdAt: 0,
    updatedAt: 0,
  })
  const view = schema.views[0] as View
  return { schema, view, title, rows: [row('1', 'Alpha job', 3, 'a'), row('2', 'Beta job', 9, 'b')] }
}

describe('database ui model', () => {
  it('orders columns: listed first, the rest after, title always visible', () => {
    const { schema, view, title } = fixture()
    const cols = columnsFor(schema, view)
    expect(cols.map((c) => c.property.id)).toEqual([title.id, 'pts', 'st'])
    const moved = moveColumn(cols, 'st', 1)
    expect(moved.map((c) => c.property)).toEqual([title.id, 'st', 'pts'])
    const hidden = setColumnVisible(cols, title.id, false)
    expect(hidden[0]?.visible).toBe(true)
    const v2 = { ...view, columns: setColumnVisible(cols, 'pts', false) }
    expect(columnsFor(schema, v2).find((c) => c.property.id === 'pts')?.visible).toBe(false)
  })

  it('clamps widths using header-aware minimums and maximum', () => {
    const { schema, view } = fixture()
    const cols = columnsFor(schema, view)
    // "Points" (6 chars) gets a header-aware minimum so its column name never truncates.
    expect(setColumnWidth(cols, 'pts', 5).find((c) => c.property === 'pts')?.width).toBeGreaterThanOrEqual(80)
    expect(setColumnWidth(cols, 'pts', 99999).find((c) => c.property === 'pts')?.width).toBe(800)
    const shortProp = makeProperty('ID', 'number', undefined, 'id')
    expect(setColumnWidth([{ property: shortProp, visible: true, width: 100 }], 'id', 5)[0]?.width).toBe(60)
  })

  it('searches every visible text, all words', () => {
    const { schema, rows } = fixture()
    expect(searchRows(schema, rows, 'job').length).toBe(2)
    expect(searchRows(schema, rows, 'beta shut').map((r) => r.id)).toEqual(['2'])
    expect(searchRows(schema, rows, '').length).toBe(2)
    expect(searchRows(schema, rows, 'zzz')).toEqual([])
  })

  it('applies conditional colors, later rules win, cell rules stay on their cell', () => {
    const { schema, view, rows } = fixture()
    const v: View = {
      ...view,
      colors: [
        { id: 'c1', color: 'red', filter: { property: 'pts', op: 'gt', value: 5 }, target: 'row' },
        { id: 'c2', color: 'green', filter: { property: 'pts', op: 'gt', value: 1 }, target: { property: 'st' } },
        { id: 'c3', color: 'blue', filter: { property: 'pts', op: 'gt', value: 8 }, target: 'row' },
      ],
    }
    const [a, b] = rows as [StoredRow, StoredRow]
    expect(colorsFor(schema, v, a, 0)).toEqual({ row: null, cells: { st: 'green' } })
    expect(colorsFor(schema, v, b, 0).row).toBe('blue')
  })

  it('round-trips flat filters and flags nested ones', () => {
    const c = { property: 'pts', op: 'gt', value: 1 }
    expect(conditionsToFilter([])).toBeNull()
    expect(flatConditions(conditionsToFilter([c]))).toEqual([c])
    expect(flatConditions(null)).toEqual([])
    expect(flatConditions({ or: [c, c] })).toBeNull()
    expect(flatConditions({ and: [{ or: [c] }] })).toBeNull()
  })

  it('formats numbers', () => {
    const { schema } = fixture()
    const p = makeProperty('X', 'number', { format: 'dollar', showAs: 'bar', divideBy: 200 }, 'x')
    expect(formatNumber(1234.5, p)).toBe('$1,234.5')
    const d = makeProperty('D', 'number', { format: 'dollar', showAs: 'number', divideBy: 1 }, 'd')
    expect(formatNumber(1234.5, d)).toBe('$1,234.5')
    expect(progressOf(50, p)).toBe(0.25)
    expect(progressOf(999, p)).toBe(1)
    expect(formatNumber(7, schema.properties[1] as typeof p)).toBe('7')
  })
})

describe('manual order', () => {
  const ids = ['a', 'b', 'c', 'd']
  it('drops above or below a row', () => {
    expect(moveTarget(ids, 'd', 'b', false)).toEqual({ id: 'd', before: 'b' })
    expect(moveTarget(ids, 'd', 'b', true)).toEqual({ id: 'd', before: 'c' })
    expect(moveTarget(ids, 'a', 'd', true)).toEqual({ id: 'a', before: null })
  })
  it('says nothing when the row would not move', () => {
    expect(moveTarget(ids, 'b', 'b', false)).toBeNull()
    expect(moveTarget(ids, 'b', 'a', true)).toBeNull()
    expect(moveTarget(ids, 'b', 'missing', false)).toBeNull()
  })
})

describe('column widths', () => {
  it('gives the title column room for a real name and the rest a readable default', () => {
    const title = { id: 't', name: 'Project', type: 'title', config: {} } as const
    const owner = { id: 'o', name: 'Owner', type: 'text', config: {} } as const
    expect(defaultColumnWidth(title)).toBeGreaterThan(defaultColumnWidth(owner))
    expect(defaultColumnWidth(owner)).toBeGreaterThanOrEqual(200)
  })
})

describe('card property choices', () => {
  it('leaves the title and the group-by property out of the card', () => {
    const schema = {
      title: 'T',
      dataSourceId: 'd',
      properties: [
        makeProperty('Name', 'title', undefined, 'title'),
        makeProperty('Owner', 'text', undefined, 'owner'),
        makeProperty('Stage', 'select', { options: [] }, 'stage'),
      ],
      views: [],
      automations: [],
      templates: [],
      locked: false,
    } as unknown as DatabaseSchema
    const view = { group: { property: 'stage', hideEmpty: false, order: [], hidden: [] } } as unknown as View
    expect(cardPropertyChoices(schema, view).map((p) => p.id)).toEqual(['owner'])
  })

  it('writes the full list out before it removes anything, and never repeats a property', () => {
    const choices = [{ id: 'a' }, { id: 'b' }, { id: 'c' }] as unknown as readonly Property[]
    expect(toggleCardProperty(null, choices, 'b', false)).toEqual(['a', 'c'])
    expect(toggleCardProperty(['a'], choices, 'b', true)).toEqual(['a', 'b'])
    expect(toggleCardProperty(['a', 'b'], choices, 'b', true)).toEqual(['a', 'b'])
  })
})
