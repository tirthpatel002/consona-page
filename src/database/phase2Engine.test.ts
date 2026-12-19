import { describe, expect, it } from 'vitest'
import { resolveComputed } from './computed'
import { importCsv, mapCsvRowsToSchema } from './csv'
import { createDatabaseEngine } from './engine'
import { createMemoryDatabaseStore } from './memoryStore'
import { cellValue, groupRows, matchesFilter, sortRows } from './query'
import { convertValue, valueToText } from './schema'
import type { DatabaseSchema, PersonValue, PropertyValue, StoredRow, View } from './types'
import { colorsFor } from './ui/model'

function must<T>(val: T | null | undefined, label = 'value'): T {
  if (val === null || val === undefined) throw new Error(`Expected ${label} to be defined`)
  return val
}

describe('Phase 2 headless engine & query capabilities', () => {
  it('supports verification property validation, conversion, text, filtering, sorting, and grouping', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'db_ver', title: 'Wiki' })
    const res = await engine.edit('db_ver', {
      steps: [
        { op: 'addProperty', id: 'ver', name: 'Verification', type: 'verification' },
        {
          op: 'addRow',
          id: 'r1',
          values: {
            title: 'Runbook A',
            ver: { state: 'verified', verifiedAt: '2027-01-01', expiresAt: '2027-12-31' },
          },
        },
        {
          op: 'addRow',
          id: 'r2',
          values: {
            title: 'Draft B',
            ver: { state: 'unverified' },
          },
        },
      ],
    })
    expect(res.ok).toBe(true)

    const db = must(await store.getDatabase('db_ver'), 'db_ver')
    const rows = await store.listRows('db_ver')
    const verProp = must(
      db.schema.properties.find((p) => p.id === 'ver'),
      'verProp',
    )

    expect(valueToText(verProp, rows[0]?.values['ver'])).toContain('Verified')
    expect(convertValue({ type: 'checkbox', id: 'c', name: 'C', config: {} }, verProp, true)).toEqual({
      state: 'verified',
    })

    const verifiedOnly = rows.filter((r) =>
      matchesFilter(db.schema, { property: 'ver', op: 'equals', value: 'verified' }, r, { now: Date.now() }),
    )
    expect(verifiedOnly.map((r) => r.id)).toEqual(['r1'])

    const sorted = sortRows(db.schema, rows, [{ property: 'ver', direction: 'desc' }])
    expect(sorted[0]?.id).toBe('r1')

    const groups = groupRows(db.schema, rows, {
      property: 'ver',
      hideEmpty: false,
      order: [],
      hidden: [],
    })
    expect(groups.map((g) => g.key)).toEqual(['verified', 'unverified'])
  })

  it('tracks currentActor on created_by and last_edited_by and supports DB metadata, covers, and reactions', async () => {
    const store = createMemoryDatabaseStore()
    const alice: PersonValue = { id: 'u_alice', name: 'Alice Lin', avatarUrl: 'https://example.com/a.png' }
    const bob: PersonValue = { id: 'u_bob', name: 'Bob Diaz' }
    const engine = createDatabaseEngine({ store, actor: alice })

    await engine.createDatabase({ id: 'db_meta', title: 'Updates' })
    const editRes = await engine.edit('db_meta', {
      steps: [
        { op: 'addProperty', id: 'cb', name: 'Created by', type: 'created_by' },
        { op: 'addProperty', id: 'eb', name: 'Edited by', type: 'last_edited_by' },
        {
          op: 'updateDatabase',
          changes: {
            description: 'Weekly engineering updates',
            icon: '📣',
            showTitle: false,
            pageLayout: {
              pinnedProperties: ['cb'],
              tabs: [{ id: 'content', label: 'Content', kind: 'content' }],
            },
          },
        },
        { op: 'addRow', id: 'p1', values: { title: 'Kickoff' } },
        { op: 'setRowCover', id: 'p1', cover: 'https://example.com/cover.jpg' },
        { op: 'toggleReaction', id: 'p1', emoji: '🎉' },
      ],
    })
    expect(editRes.ok).toBe(true)

    // Unsafe cover URL is rejected.
    const badCover = await engine.edit('db_meta', {
      steps: [{ op: 'setRowCover', id: 'p1', cover: 'javascript:alert(1)' }],
    })
    expect(badCover.ok).toBe(false)

    // Subsequent edit by Bob updates lastEditedBy while preserving createdBy = Alice.
    const bobRes = await engine.edit('db_meta', {
      actor: bob,
      steps: [
        { op: 'updateRow', id: 'p1', values: { title: 'Kickoff updated' } },
        { op: 'toggleReaction', id: 'p1', emoji: '🎉' },
      ],
    })
    expect(bobRes.ok).toBe(true)

    const db = must(await store.getDatabase('db_meta'), 'db_meta')
    const rows = await store.listRows('db_meta')
    const p1 = must(rows[0], 'p1')
    expect(db.schema.description).toBe('Weekly engineering updates')
    expect(db.schema.icon).toBe('📣')
    expect(db.schema.showTitle).toBe(false)
    expect(db.schema.pageLayout?.pinnedProperties).toEqual(['cb'])
    expect(p1.cover).toBe('https://example.com/cover.jpg')
    expect(p1.createdBy?.name).toBe('Alice Lin')
    expect(p1.lastEditedBy?.name).toBe('Bob Diaz')
    expect(p1.reactions?.['🎉']).toEqual(['u_alice', 'u_bob'])

    const cbProp = must(
      db.schema.properties.find((p) => p.id === 'cb'),
      'cb',
    )
    const ebProp = must(
      db.schema.properties.find((p) => p.id === 'eb'),
      'eb',
    )
    expect((cellValue(cbProp, p1) as PersonValue[]).map((x) => x.name)).toEqual(['Alice Lin'])
    expect((cellValue(ebProp, p1) as PersonValue[]).map((x) => x.name)).toEqual(['Bob Diaz'])

    // Toggling Alice's reaction off removes only Alice.
    await engine.edit('db_meta', { steps: [{ op: 'toggleReaction', id: 'p1', emoji: '🎉' }] })
    const afterToggle = must((await store.listRows('db_meta'))[0], 'afterToggle')
    expect(afterToggle.reactions?.['🎉']).toEqual(['u_bob'])
  })

  it('supports undo and redo stacks with redo clearing on fresh edit', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'db_hist', title: 'History' })
    expect(engine.canUndo('db_hist')).toBe(false)
    expect(engine.canRedo('db_hist')).toBe(false)

    await engine.edit('db_hist', { steps: [{ op: 'addRow', id: 'r1', values: { title: 'V1' } }] })
    await engine.edit('db_hist', { steps: [{ op: 'updateRow', id: 'r1', values: { title: 'V2' } }] })
    expect(engine.canUndo('db_hist')).toBe(true)
    expect(engine.canRedo('db_hist')).toBe(false)

    const u1 = await engine.undo('db_hist')
    expect(u1.ok).toBe(true)
    expect((await store.listRows('db_hist'))[0]?.values['title']).toBe('V1')
    expect(engine.canRedo('db_hist')).toBe(true)

    const r1 = await engine.redo('db_hist')
    expect(r1.ok).toBe(true)
    expect((await store.listRows('db_hist'))[0]?.values['title']).toBe('V2')
    expect(engine.canRedo('db_hist')).toBe(false)

    // Undo once then perform a new edit — redo stack should be cleared.
    await engine.undo('db_hist')
    expect(engine.canRedo('db_hist')).toBe(true)
    await engine.edit('db_hist', { steps: [{ op: 'updateRow', id: 'r1', values: { title: 'V3' } }] })
    expect(engine.canRedo('db_hist')).toBe(false)
    const emptyRedo = await engine.redo('db_hist')
    expect(emptyRedo.ok).toBe(false)
    if (!emptyRedo.ok) expect(emptyRedo.errors[0]?.code).toBe('nothing_to_redo')
  })

  it('evaluates Formulas 2.0 relational .map(current.prop(...)), rich style(), validated link(), and auto-inferred resultType', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'db_tasks', title: 'Tasks' })
    await engine.edit('db_tasks', {
      steps: [
        { op: 'addProperty', id: 'hours', name: 'Hours', type: 'number' },
        {
          op: 'addProperty',
          id: 'tag',
          name: 'Tag',
          type: 'select',
          config: { options: [{ id: 't1', name: 'Core', color: 'blue' }] },
        },
        { op: 'addRow', id: 't1', values: { title: 'Schema', hours: 5, tag: 't1' } },
        { op: 'addRow', id: 't2', values: { title: 'UI', hours: 8, tag: 't1' } },
      ],
    })

    await engine.createDatabase({ id: 'db_proj', title: 'Projects' })
    await engine.edit('db_proj', {
      steps: [
        {
          op: 'addProperty',
          id: 'tasks',
          name: 'Tasks',
          type: 'relation',
          config: { targetDatabaseId: 'db_tasks', reverseId: null, limitOne: false },
        },
        {
          op: 'addProperty',
          id: 'total_hours',
          name: 'Total hours',
          type: 'formula',
          config: { expression: 'prop("Tasks").map(current.prop("Hours")).sum()' },
        },
        {
          op: 'addProperty',
          id: 'styled_badge',
          name: 'Badge',
          type: 'formula',
          config: {
            expression: 'style(prop("Name"), "b", "green") + " " + link("Docs", "https://example.com/docs")',
          },
        },
        {
          op: 'addProperty',
          id: 'bad_link',
          name: 'Bad link',
          type: 'formula',
          config: { expression: 'link("Xss", "javascript:alert(1)")' },
        },
        {
          op: 'addProperty',
          id: 'roll_orig',
          name: 'Task tags',
          type: 'rollup',
          config: { relation: 'tasks', property: 'tag', calculation: 'show_original' },
        },
        { op: 'addRow', id: 'p1', values: { title: 'Launch', tasks: ['t1', 't2'] } },
      ],
    })

    const db = must(await store.getDatabase('db_proj'), 'db_proj')
    const rows = await store.listRows('db_proj')
    const computed = await resolveComputed(store, 'db_proj', db.schema, rows, Date.parse('2027-02-01T00:00:00Z'))

    // Relational map + sum + auto-inferred resultType === 'number' (exposed as derived number property)
    const row = must(computed.rows[0], 'computed row')
    expect(row.values['total_hours']).toBe(13)
    const totalProp = must(
      computed.schema.properties.find((p) => p.id === 'total_hours'),
      'total_hours',
    )
    expect(totalProp.type).toBe('number')

    // Rich style() + link() structured spans
    const spans = computed.rich?.['styled_badge']?.['p1']
    expect(spans).toBeDefined()
    expect(spans?.some((s) => s.text === 'Launch' && s.styles?.includes('b') && s.styles?.includes('green'))).toBe(true)
    expect(spans?.some((s) => s.text === 'Docs' && s.url === 'https://example.com/docs')).toBe(true)

    // Unsafe javascript: link rejected (produces no url)
    const badSpans = computed.rich?.['bad_link']?.['p1']
    expect(badSpans?.some((s) => Boolean(s.url))).toBeFalsy()

    // Rollup show_original preserves structured targetProperty and raw related rows
    const orig = computed.rollupOriginals?.['roll_orig']?.['p1']
    expect(orig).toBeDefined()
    expect(orig?.property.type).toBe('select')
    expect(orig?.rows.map((r) => r.values['tag'])).toEqual(['t1', 't1'])
  })

  it('infers column types on CSV import and maps rows cleanly into an existing schema', () => {
    const csv = [
      'Name,Budget,Done,Due,Site,Contact,Stage',
      'Alpha,1200,true,2027-03-01,https://alpha.example,a@example.com,Build',
      'Beta,2400,false,2027-04-01,https://beta.example,b@example.com,Launch',
      'Gamma,1800,true,2027-05-01,https://gamma.example,c@example.com,Build',
      'Delta,900,false,2027-06-01,https://delta.example,d@example.com,Launch',
    ].join('\n')

    const imported = importCsv(csv, 'Imported')
    const byName = new Map(imported.schema.properties.map((p) => [p.name, p.type]))
    expect(byName.get('Name')).toBe('title')
    expect(byName.get('Budget')).toBe('number')
    expect(byName.get('Done')).toBe('checkbox')
    expect(byName.get('Due')).toBe('date')
    expect(byName.get('Site')).toBe('url')
    expect(byName.get('Contact')).toBe('email')
    expect(byName.get('Stage')).toBe('select')
    const budgetId = must(
      imported.schema.properties.find((p) => p.name === 'Budget'),
      'Budget',
    ).id
    const doneId = must(
      imported.schema.properties.find((p) => p.name === 'Done'),
      'Done',
    ).id
    expect(imported.rows[0]?.[budgetId]).toBe(1200)
    expect(imported.rows[0]?.[doneId]).toBe(true)

    const mapped = mapCsvRowsToSchema(csv, imported.schema)
    expect(mapped.steps).toHaveLength(4)
  })

  it('groups by relative dates, status groups, and per-person splitting', () => {
    const now = Date.parse('2027-02-10T12:00:00Z')
    const schema: DatabaseSchema = {
      title: 'Grouping',
      dataSourceId: 'ds_grp',
      properties: [
        { id: 'title', name: 'Name', type: 'title', config: {} },
        { id: 'due', name: 'Due', type: 'date', config: { includeTime: false } },
        {
          id: 'st',
          name: 'Status',
          type: 'status',
          config: {
            options: [
              { id: 's1', name: 'Backlog', color: 'gray' },
              { id: 's2', name: 'Active', color: 'blue' },
              { id: 's3', name: 'Blocked', color: 'red' },
              { id: 's4', name: 'Shipped', color: 'green' },
            ],
            groups: [
              { id: 'g1', name: 'To-do', color: 'gray', optionIds: ['s1'] },
              { id: 'g2', name: 'In progress', color: 'blue', optionIds: ['s2', 's3'] },
              { id: 'g3', name: 'Complete', color: 'green', optionIds: ['s4'] },
            ],
          },
        },
        {
          id: 'people',
          name: 'People',
          type: 'person',
          config: {
            people: [
              { id: 'p1', name: 'Ada' },
              { id: 'p2', name: 'Ben' },
            ],
          },
        },
      ],
      views: [],
      automations: [],
      templates: [],
      locked: false,
    }
    const row = (id: string, values: Record<string, PropertyValue>): StoredRow => ({
      id,
      databaseId: 'd_grp',
      values,
      revision: 1,
      seq: 1,
      createdAt: now,
      updatedAt: now,
    })
    const rows: StoredRow[] = [
      row('r_over', {
        title: 'Past',
        due: { start: '2027-02-01' },
        st: 's2',
        people: [
          { id: 'p1', name: 'Ada' },
          { id: 'p2', name: 'Ben' },
        ],
      }),
      row('r_today', { title: 'Today', due: { start: '2027-02-10' }, st: 's3', people: [{ id: 'p1', name: 'Ada' }] }),
      row('r_tom', { title: 'Tomorrow', due: { start: '2027-02-11' }, st: 's1', people: [] }),
      row('r_next7', {
        title: 'Next week',
        due: { start: '2027-02-15' },
        st: 's4',
        people: [{ id: 'p2', name: 'Ben' }],
      }),
      row('r_later', { title: 'Later', due: { start: '2027-04-01' }, st: 's1', people: [] }),
      row('r_none', { title: 'No date', st: 's1', people: [] }),
    ]

    const relGroups = groupRows(
      schema,
      rows,
      { property: 'due', by: 'relative', hideEmpty: false, order: [], hidden: [] },
      { now },
    )
    expect(relGroups.map((g) => g.label)).toEqual(['Overdue', 'Today', 'Tomorrow', 'Next 7 days', 'Later', 'No date'])
    expect(relGroups.map((g) => g.rows.map((r) => r.id))).toEqual([
      ['r_over'],
      ['r_today'],
      ['r_tom'],
      ['r_next7'],
      ['r_later'],
      ['r_none'],
    ])

    const statusGroups = groupRows(schema, rows, {
      property: 'st',
      statusBy: 'group',
      hideEmpty: true,
      order: [],
      hidden: [],
    })
    expect(statusGroups.map((g) => g.label)).toEqual(['To-do', 'In progress', 'Complete'])
    expect(statusGroups[1]?.rows.map((r) => r.id)).toEqual(['r_over', 'r_today'])

    const personGroups = groupRows(schema, rows, {
      property: 'people',
      hideEmpty: false,
      order: [],
      hidden: [],
    })
    const ada = personGroups.find((g) => g.key === 'p1')
    const ben = personGroups.find((g) => g.key === 'p2')
    // r_over has BOTH Ada and Ben so it appears in both groups.
    expect(ada?.rows.map((r) => r.id)).toContain('r_over')
    expect(ben?.rows.map((r) => r.id)).toContain('r_over')
  })

  it('fires propertyEdited automation only for matching value filter, resolves template @Today/@Now tokens, and evaluates compound conditional colors with textColor', async () => {
    const store = createMemoryDatabaseStore()
    const fixedNow = Date.parse('2027-03-15T14:30:00Z')
    const engine = createDatabaseEngine({ store, now: () => fixedNow })
    await engine.createDatabase({ id: 'db_auto', title: 'Ops' })
    const setup = await engine.edit('db_auto', {
      steps: [
        {
          op: 'addProperty',
          id: 'st',
          name: 'Status',
          type: 'select',
          config: {
            options: [
              { id: 'open', name: 'Open', color: 'blue' },
              { id: 'done', name: 'Done', color: 'green' },
            ],
          },
        },
        { op: 'addProperty', id: 'done_flag', name: 'Flag', type: 'checkbox' },
        { op: 'addProperty', id: 'due', name: 'Due', type: 'date' },
        {
          op: 'addAutomation',
          id: 'a1',
          name: 'Flag when Done',
          enabled: true,
          trigger: { type: 'propertyEdited', property: 'st', value: 'done' },
          action: [{ do: 'editThisRow', values: { done_flag: true } }],
        },
        {
          op: 'addTemplate',
          id: 'tpl_1',
          name: 'Daily standup',
          icon: '🗓️',
          isDefault: true,
          values: { title: 'Standup @Today', due: { start: '@Today' } },
        },
        { op: 'addRow', id: 'r1', values: { title: 'Ticket 1', st: 'open', done_flag: false } },
      ],
    })
    expect(setup.ok).toBe(true)

    // Editing to 'open' must NOT trigger automation (target value is 'done').
    await engine.edit('db_auto', { steps: [{ op: 'updateRow', id: 'r1', values: { st: 'open' } }] })
    expect(Boolean((await store.listRows('db_auto')).find((r) => r.id === 'r1')?.values['done_flag'])).toBe(false)

    // Editing to 'done' MUST trigger automation.
    await engine.edit('db_auto', { steps: [{ op: 'updateRow', id: 'r1', values: { st: 'done' } }] })
    expect((await store.listRows('db_auto')).find((r) => r.id === 'r1')?.values['done_flag']).toBe(true)

    // Instantiating template resolves @Today and copies icon.
    await engine.edit('db_auto', { steps: [{ op: 'addRow', id: 'r2', templateId: 'tpl_1' }] })
    const r2 = must(
      (await store.listRows('db_auto')).find((r) => r.id === 'r2'),
      'r2',
    )
    expect(r2.icon).toBe('🗓️')
    expect(r2.values['title']).toBe('Standup 2027-03-15')
    expect(r2.values['due']).toEqual({ start: '2027-03-15' })

    // Compound AND/OR conditional colors + textColor
    const db = must(await store.getDatabase('db_auto'), 'db_auto')
    const baseView = must(db.schema.views[0], 'baseView')
    const view: View = {
      ...baseView,
      colors: [
        {
          id: 'c1',
          target: 'row',
          color: 'green',
          textColor: 'green',
          filter: {
            and: [
              { property: 'st', op: 'equals', value: 'done' },
              { property: 'done_flag', op: 'equals', value: true },
            ],
          },
        },
      ],
    }
    const r1 = must(
      (await store.listRows('db_auto')).find((r) => r.id === 'r1'),
      'r1',
    )
    const colors = colorsFor(db.schema, view, r1, fixedNow)
    expect(colors.row).toBe('green')
    expect(colors.rowText).toBe('green')
  })
})
