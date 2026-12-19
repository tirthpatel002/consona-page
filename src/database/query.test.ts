import { describe, expect, it } from 'vitest'
import { addProperty, defaultView, makeProperty, newDatabaseSchema } from './schema'
import {
  calculate,
  calculationsFor,
  filterOps,
  groupRows,
  matchesFilter,
  queryView,
  QueryError,
  sortRows,
  validateFilter,
} from './query'
import type { FilterNode, Property, PropertyValue, StoredRow } from './types'

const NOW = Date.parse('2026-12-04T12:00:00Z')
const ctx = { now: NOW }

let schema = newDatabaseSchema('Tasks')
schema = addProperty(schema, makeProperty('Points', 'number', undefined, 'points'))
schema = addProperty(
  schema,
  makeProperty(
    'Area',
    'select',
    {
      options: [
        { id: 'web', name: 'Web', color: 'blue' },
        { id: 'api', name: 'API', color: 'red' },
      ],
    },
    'area',
  ),
)
schema = addProperty(
  schema,
  makeProperty(
    'Tags',
    'multi_select',
    {
      options: [
        { id: 'bug', name: 'Bug', color: 'red' },
        { id: 'ux', name: 'UX', color: 'pink' },
      ],
    },
    'tags',
  ),
)
schema = addProperty(schema, makeProperty('State', 'status', undefined, 'state'))
schema = addProperty(schema, makeProperty('Due', 'date', undefined, 'due'))
schema = addProperty(schema, makeProperty('Done', 'checkbox', undefined, 'done'))
schema = addProperty(schema, makeProperty('Notes', 'text', undefined, 'notes'))

const row = (n: number, values: Record<string, PropertyValue>): StoredRow => ({
  id: `r${String(n)}`,
  databaseId: 'db',
  values,
  revision: 1,
  seq: n,
  createdAt: Date.parse('2026-12-01T00:00:00Z') + n * 1000,
  updatedAt: Date.parse('2026-12-02T00:00:00Z') + n * 1000,
})

// Reference table: every expected output below was worked out by hand from these eight rows.
const rows: StoredRow[] = [
  row(1, {
    title: 'Alpha',
    points: 5,
    area: 'web',
    tags: ['bug'],
    state: 'done',
    due: { start: '2026-11-30' },
    done: true,
    notes: 'first note',
  }),
  row(2, {
    title: 'bravo',
    points: 3,
    area: 'api',
    tags: ['bug', 'ux'],
    state: 'in-progress',
    due: { start: '2026-12-04' },
    notes: 'second',
  }),
  row(3, {
    title: 'Charlie',
    points: 8,
    area: 'web',
    state: 'not-started',
    due: { start: '2026-12-06', end: '2026-12-09' },
  }),
  row(4, { title: 'delta', area: 'api', tags: ['ux'], state: 'done', due: { start: '2027-01-15' }, done: true }),
  row(5, { title: 'Echo', points: 3, state: 'in-progress' }),
  row(6, {
    title: 'foxtrot',
    points: 13,
    area: 'web',
    tags: ['ux'],
    due: { start: '2026-12-04T15:30' },
    notes: 'Note about FOX',
  }),
  row(7, { title: 'Golf', points: 1, area: 'api', state: 'not-started', due: { start: '2025-12-04' } }),
  row(8, { title: '', points: 2 }),
]
const ids = (list: readonly StoredRow[]) => list.map((r) => r.id).join(',')
const f = (node: FilterNode) => ids(rows.filter((r) => matchesFilter(schema, node, r, ctx)))
const c = (property: string, op: string, value?: PropertyValue | boolean): FilterNode =>
  ({ property, op, ...(value === undefined ? {} : { value }) }) as FilterNode

describe('filters', () => {
  it('text', () => {
    expect(f(c('title', 'equals', 'ALPHA'))).toBe('r1')
    expect(f(c('title', 'contains', 'l'))).toBe('r1,r3,r4,r7')
    expect(f(c('title', 'starts_with', 'f'))).toBe('r6')
    expect(f(c('title', 'ends_with', 'o'))).toBe('r2,r5')
    expect(f(c('title', 'is_empty'))).toBe('r8')
    expect(f(c('notes', 'not_contains', 'note'))).toBe('r2,r3,r4,r5,r7,r8')
    expect(f(c('notes', 'is_not_empty'))).toBe('r1,r2,r6')
  })
  it('number', () => {
    expect(f(c('points', 'equals', 3))).toBe('r2,r5')
    expect(f(c('points', 'gt', 5))).toBe('r3,r6')
    expect(f(c('points', 'gte', 5))).toBe('r1,r3,r6')
    expect(f(c('points', 'lt', 3))).toBe('r7,r8')
    expect(f(c('points', 'lte', 3))).toBe('r2,r5,r7,r8')
    expect(f(c('points', 'is_empty'))).toBe('r4')
    expect(f(c('points', 'not_equals', 3))).toBe('r1,r3,r4,r6,r7,r8')
  })
  it('select, multi-select, status and checkbox', () => {
    expect(f(c('area', 'equals', 'web'))).toBe('r1,r3,r6')
    expect(f(c('area', 'is_empty'))).toBe('r5,r8')
    expect(f(c('area', 'not_equals', 'web'))).toBe('r2,r4,r5,r7,r8')
    expect(f(c('tags', 'contains', 'ux'))).toBe('r2,r4,r6')
    expect(f(c('tags', 'not_contains', 'bug'))).toBe('r3,r4,r5,r6,r7,r8')
    expect(f(c('tags', 'is_empty'))).toBe('r3,r5,r7,r8')
    expect(f(c('state', 'equals', 'done'))).toBe('r1,r4')
    expect(f(c('state', 'in_group', 'complete'))).toBe('r1,r4')
    expect(f(c('state', 'not_in_group', 'todo'))).toBe('r1,r2,r4,r5,r6,r8')
    expect(f(c('done', 'equals', true))).toBe('r1,r4')
    expect(f(c('done', 'equals', false))).toBe('r2,r3,r5,r6,r7,r8')
  })
  it('date', () => {
    expect(f(c('due', 'equals', '2026-12-04'))).toBe('r2,r6')
    expect(f(c('due', 'equals', '2026-12-08'))).toBe('r3')
    expect(f(c('due', 'before', '2026-12-04'))).toBe('r1,r7')
    expect(f(c('due', 'after', '2026-12-04'))).toBe('r3,r4')
    expect(f(c('due', 'on_or_before', '2026-12-04'))).toBe('r1,r2,r6,r7')
    expect(f(c('due', 'on_or_after', '2026-12-09'))).toBe('r3,r4')
    expect(f(c('due', 'is_empty'))).toBe('r5,r8')
    // Relative windows are calendar windows, not rolling ones: NOW is Friday 4 Dec 2026.
    expect(f(c('due', 'past_week'))).toBe('')
    expect(f(c('due', 'this_week'))).toBe('r1,r2,r6')
    expect(f(c('due', 'next_week'))).toBe('r3')
    expect(f(c('due', 'past_month'))).toBe('r1')
    expect(f(c('due', 'this_month'))).toBe('r2,r3,r6')
    expect(f(c('due', 'next_month'))).toBe('r4')
    expect(f(c('due', 'past_year'))).toBe('r7')
    expect(f(c('due', 'this_year'))).toBe('r1,r2,r3,r6')
    expect(f(c('due', 'next_year'))).toBe('r4')
  })
  it('created time uses the row, not stored values', () => {
    expect(f(c('created_never', 'equals', '2026-12-01'))).toBe('')
  })
  it('AND, OR and nesting', () => {
    expect(f({ and: [c('area', 'equals', 'web'), c('points', 'gt', 4)] })).toBe('r1,r3,r6')
    expect(f({ or: [c('area', 'equals', 'api'), c('done', 'equals', true)] })).toBe('r1,r2,r4,r7')
    expect(
      f({
        and: [
          { or: [c('area', 'equals', 'api'), c('tags', 'contains', 'bug')] },
          { and: [c('points', 'gte', 3), c('done', 'equals', false)] },
        ],
      }),
    ).toBe('r2')
    expect(f({ and: [] })).toBe('r1,r2,r3,r4,r5,r6,r7,r8')
  })
})

describe('relative date filters', () => {
  // Wednesday 6 January 2027, 02:00 UTC: still 6 January in UTC, already 07:30 on 6 January in Kolkata
  // (both agree), while 21:00 UTC on 5 January is already 6 January in Kolkata.
  const at = (iso: string) => ({ now: Date.parse(iso) })
  const withDays = (days: readonly (string | undefined)[]) =>
    days.map((day, i) =>
      row(i + 20, day ? { title: `d${String(i)}`, due: { start: day } } : { title: `d${String(i)}` }),
    )
  const dueRows = withDays([
    '2027-01-04', // one week ago from 11 Jan
    '2027-01-05',
    '2027-01-06',
    '2027-01-07',
    '2027-01-11',
    '2027-02-06',
    '2026-12-30',
    '2026-12-31',
  ])
  const hits = (node: FilterNode, context: { now: number; timeZone?: string }) =>
    ids(dueRows.filter((r) => matchesFilter(schema, node, r, context)))

  it('day steps land on single calendar days', () => {
    const ctx6 = at('2027-01-06T09:00:00Z')
    expect(hits(c('due', 'today'), ctx6)).toBe('r22')
    expect(hits(c('due', 'tomorrow'), ctx6)).toBe('r23')
    expect(hits(c('due', 'yesterday'), ctx6)).toBe('r21')
    expect(hits(c('due', 'one_week_ago'), ctx6)).toBe('r26')
    expect(hits(c('due', 'one_week_from_now'), at('2027-01-04T09:00:00Z'))).toBe('r24')
    expect(hits(c('due', 'one_month_ago'), at('2027-02-06T09:00:00Z'))).toBe('r22')
    expect(hits(c('due', 'one_month_from_now'), at('2027-01-06T09:00:00Z'))).toBe('r25')
  })

  it('months and years are calendar spans, and clamp short months', () => {
    const ctx6 = at('2027-01-06T09:00:00Z')
    expect(hits(c('due', 'this_month'), ctx6)).toBe('r20,r21,r22,r23,r24')
    expect(hits(c('due', 'next_month'), ctx6)).toBe('r25')
    expect(hits(c('due', 'past_month'), ctx6)).toBe('r26,r27')
    expect(hits(c('due', 'this_year'), ctx6)).toBe('r20,r21,r22,r23,r24,r25')
    // 31 January plus one month is 28 February, not 3 March.
    const jan31 = at('2027-01-31T09:00:00Z')
    expect(hits(c('due', 'one_month_from_now'), jan31)).toBe('')
    expect(hits(c('due', 'tomorrow'), jan31)).toBe('')
  })

  it('"today" follows the reader zone, not UTC', () => {
    // 21:00 UTC on 5 January is already 02:30 on 6 January in Kolkata.
    const lateUtc = { now: Date.parse('2027-01-05T21:00:00Z') }
    expect(hits(c('due', 'today'), lateUtc)).toBe('r21')
    expect(hits(c('due', 'today'), { ...lateUtc, timeZone: 'Asia/Kolkata' })).toBe('r22')
    expect(hits(c('due', 'tomorrow'), { ...lateUtc, timeZone: 'Asia/Kolkata' })).toBe('r23')
  })
})

describe('filter validation', () => {
  const code = (node: FilterNode) => {
    try {
      validateFilter(schema, node)
    } catch (error) {
      return error instanceof QueryError ? error.code : 'other'
    }
    return 'ok'
  }
  it('rejects bad properties, operators and values', () => {
    expect(code(c('nope', 'equals', 'x'))).toBe('unknown_property')
    expect(code(c('points', 'contains', '1'))).toBe('invalid_operator')
    expect(code(c('points', 'gt', 'a' as never))).toBe('invalid_value')
    expect(code(c('area', 'equals', 'ghost'))).toBe('invalid_value')
    expect(code(c('state', 'in_group', 'nope'))).toBe('invalid_value')
    expect(code(c('points', 'gt', 3))).toBe('ok')
    expect(code(c('done', 'equals', 'yes' as never))).toBe('invalid_value')
  })
  it('allows three levels of groups and refuses a fourth', () => {
    const leaf = c('points', 'gt', 1)
    expect(code({ and: [{ or: [{ and: [leaf] }] }] })).toBe('ok')
    expect(code({ and: [{ or: [{ and: [{ or: [leaf] }] }] }] })).toBe('too_deep')
  })
  it('offers operators per type', () => {
    expect(filterOps('files')).toEqual(['is_empty', 'is_not_empty'])
    expect(filterOps('status')).toContain('in_group')
    expect(filterOps('date')).toContain('next_week')
  })
})

describe('sort', () => {
  it('sorts text case-insensitively and puts empty last in both directions', () => {
    expect(ids(sortRows(schema, rows, [{ property: 'title', direction: 'asc' }]))).toBe('r1,r2,r3,r4,r5,r6,r7,r8')
    expect(ids(sortRows(schema, rows, [{ property: 'title', direction: 'desc' }]))).toBe('r7,r6,r5,r4,r3,r2,r1,r8')
  })
  it('sorts numbers, with ties by the next rule then creation order', () => {
    expect(ids(sortRows(schema, rows, [{ property: 'points', direction: 'desc' }]))).toBe('r6,r3,r1,r2,r5,r8,r7,r4')
    expect(
      ids(
        sortRows(schema, rows, [
          { property: 'points', direction: 'asc' },
          { property: 'title', direction: 'desc' },
        ]),
      ),
    ).toBe('r7,r8,r5,r2,r1,r3,r6,r4')
  })
  it('sorts select values by option order, not alphabetically, and dates by start', () => {
    expect(ids(sortRows(schema, rows, [{ property: 'area', direction: 'asc' }]))).toBe('r1,r3,r6,r2,r4,r7,r5,r8')
    expect(ids(sortRows(schema, rows, [{ property: 'state', direction: 'asc' }]))).toBe('r3,r7,r2,r5,r1,r4,r6,r8')
    expect(ids(sortRows(schema, rows, [{ property: 'due', direction: 'asc' }]))).toBe('r7,r1,r2,r6,r3,r4,r5,r8')
  })
})

describe('group', () => {
  it('groups by select in option order with an empty group first, hides empty groups on request', () => {
    const g = groupRows(schema, rows, { property: 'area', hideEmpty: false, order: [], hidden: [] })
    expect(g.map((x) => `${x.key || '-'}:${ids(x.rows)}`)).toEqual(['-:r5,r8', 'web:r1,r3,r6', 'api:r2,r4,r7'])
    const none = groupRows(
      schema,
      rows.filter((r) => r.values.area),
      { property: 'area', hideEmpty: true, order: [], hidden: [] },
    )
    expect(none.map((x) => x.key)).toEqual(['web', 'api'])
  })
  it('puts a row with several tags in each of its groups; manual order and hidden groups apply', () => {
    const g = groupRows(schema, rows, { property: 'tags', hideEmpty: true, order: ['ux'], hidden: [] })
    expect(g.map((x) => `${x.key || '-'}:${ids(x.rows)}`)).toEqual(['ux:r2,r4,r6', '-:r3,r5,r7,r8', 'bug:r1,r2'])
    const h = groupRows(schema, rows, { property: 'tags', hideEmpty: true, order: [], hidden: [''] })
    expect(h.map((x) => x.key)).toEqual(['bug', 'ux'])
  })
  it('groups dates by month and checkboxes by state', () => {
    const m = groupRows(schema, rows, { property: 'due', by: 'month', hideEmpty: false, order: [], hidden: [] })
    expect(m.map((x) => `${x.key || '-'}:${ids(x.rows)}`)).toEqual([
      '2025-12:r7',
      '2026-11:r1',
      '2026-12:r2,r3,r6',
      '2027-01:r4',
      '-:r5,r8',
    ])
    const k = groupRows(schema, rows, { property: 'done', hideEmpty: false, order: [], hidden: [] })
    expect(k.map((x) => `${x.key}:${ids(x.rows)}`)).toEqual(['unchecked:r2,r3,r5,r6,r7,r8', 'checked:r1,r4'])
  })
})

describe('calculations', () => {
  const p = (id: string) => schema.properties.find((x) => x.id === id) ?? (schema.properties[0] as Property)
  it('counts and percentages', () => {
    expect(calculate(p('points'), rows, 'count')).toBe(8)
    expect(calculate(p('points'), rows, 'count_empty')).toBe(1)
    expect(calculate(p('points'), rows, 'count_not_empty')).toBe(7)
    expect(calculate(p('area'), rows, 'percent_empty')).toBe(25)
    expect(calculate(p('area'), rows, 'count_unique')).toBe(2)
    expect(calculate(p('tags'), rows, 'count_unique')).toBe(2)
  })
  it('numbers', () => {
    expect(calculate(p('points'), rows, 'sum')).toBe(35)
    expect(calculate(p('points'), rows, 'average')).toBe(5)
    expect(calculate(p('points'), rows, 'median')).toBe(3)
    expect(calculate(p('points'), rows, 'min')).toBe(1)
    expect(calculate(p('points'), rows, 'max')).toBe(13)
    expect(calculate(p('points'), rows, 'range')).toBe(12)
    expect(calculate(p('points'), [], 'average')).toBeNull()
  })
  it('dates and checkboxes', () => {
    expect(calculate(p('due'), rows, 'earliest')).toBe('2025-12-04T00:00:00.000Z')
    expect(calculate(p('due'), rows, 'latest')).toBe('2027-01-15T00:00:00.000Z')
    expect(calculate(p('due'), rows, 'date_range')).toBe(407)
    expect(calculate(p('done'), rows, 'checked')).toBe(2)
    expect(calculate(p('done'), rows, 'percent_checked')).toBe(25)
    expect(calculationsFor('checkbox')).toContain('percent_unchecked')
    expect(calculationsFor('number')).toContain('median')
  })
})

describe('queryView', () => {
  it('applies filter, sort, group, sub-group and calculations together', () => {
    const view = {
      ...defaultView('table'),
      filter: c('points', 'is_not_empty'),
      sorts: [{ property: 'points', direction: 'desc' as const }],
      group: { property: 'area', hideEmpty: true, order: [], hidden: [] },
      subGroup: { property: 'done', hideEmpty: true, order: [], hidden: [] },
      calculations: { points: 'sum' as const },
    }
    const result = queryView(schema, rows, view, ctx, c('title', 'is_not_empty'))
    expect(ids(result.rows)).toBe('r6,r3,r1,r2,r5,r7')
    expect(result.groups?.map((g) => `${g.key || '-'}:${ids(g.rows)}`)).toEqual(['-:r5', 'web:r6,r3,r1', 'api:r2,r7'])
    expect(result.groups?.[1]?.sub?.map((s) => `${s.key}:${ids(s.rows)}`)).toEqual(['unchecked:r6,r3', 'checked:r1'])
    expect(result.calculations.points).toBe(33)
  })
  it('stays correct and quick on 1,000 rows', () => {
    const many = Array.from({ length: 1000 }, (_, i) =>
      row(i + 1, { title: `Row ${String(i)}`, points: i % 10, area: i % 2 ? 'web' : 'api' }),
    )
    const view = {
      ...defaultView('table'),
      filter: { and: [c('area', 'equals', 'web'), c('points', 'gte', 5)] } as FilterNode,
      sorts: [{ property: 'points', direction: 'desc' as const }],
    }
    const start = performance.now()
    const result = queryView(schema, many, view, ctx)
    expect(performance.now() - start).toBeLessThan(500)
    expect(result.rows.length).toBe(300)
    expect(result.rows.every((r) => r.values.area === 'web' && (r.values.points as number) >= 5)).toBe(true)
  })
})
