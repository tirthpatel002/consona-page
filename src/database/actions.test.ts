import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { createDatabaseEngine } from './engine'
import { createMemoryDatabaseStore } from './memoryStore'
import { parseActionSteps, resolveVariables } from './actions'
import type { StoredRow } from './types'

const setup = async () => {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Tasks' })
  await engine.createDatabase({ id: 'd2', title: 'Log' })
  await engine.edit('d1', { steps: [{ op: 'addProperty', id: 'pts', name: 'Points', type: 'number' }] })
  await engine.edit('d2', { steps: [{ op: 'addProperty', id: 'pts', name: 'Points', type: 'number' }] })
  return { store, engine }
}

describe('actions', () => {
  it('parses action steps and drops malformed ones', () => {
    expect(
      parseActionSteps([
        { do: 'addRowTo', database: 'd2', values: { title: 'x' } },
        { do: 'nope' },
        'junk',
        { do: 'openUrl', url: 'javascript:alert(1)' },
        { do: 'openUrl', url: 'data:text/html,<script>alert(1)</script>' },
        { do: 'openUrl', url: 'https://example.com' },
      ]),
    ).toEqual([
      { do: 'addRowTo', database: 'd2', values: { title: 'x' } },
      { do: 'openUrl', url: 'https://example.com' },
    ])
    expect(parseActionSteps('no')).toEqual([])
  })

  it('blocks non-http(s) resolved openUrl values at runtime', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        {
          op: 'addProperty',
          id: 'btn',
          name: 'Open',
          type: 'button',
          config: { action: [{ do: 'openUrl', url: '{{Name}}' }] },
        },
        { op: 'addRow', id: 'bad', values: { title: 'javascript:alert(1)' } },
        { op: 'addRow', id: 'good', values: { title: 'https://example.com/ok' } },
      ],
    })
    const opened: string[] = []
    const badRun = await engine.runButton('d1', 'bad', 'btn', { openUrl: (u) => opened.push(u) })
    expect(badRun.ok).toBe(false)
    expect(opened).toEqual([])
    const goodRun = await engine.runButton('d1', 'good', 'btn', { openUrl: (u) => opened.push(u) })
    expect(goodRun.ok).toBe(true)
    expect(opened).toEqual(['https://example.com/ok'])
  })

  it('fills variables from the source row', () => {
    const row = { id: 'r1', values: { title: 'Fix bug', pts: 5 } } as unknown as StoredRow
    const props = [
      { id: 'title', name: 'Name', type: 'title', config: {} },
      { id: 'pts', name: 'Points', type: 'number', config: { format: 'number', showAs: 'number', divideBy: 100 } },
    ] as never
    expect(resolveVariables('From {{Name}} ({{ Points }} pts)', row, props)).toBe('From Fix bug (5 pts)')
    expect(resolveVariables('{{Unknown}} left', row, props)).toBe(' left')
  })

  it('a button on a row creates a page in another database with variables filled in', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        {
          op: 'addProperty',
          id: 'btn',
          name: 'Log it',
          type: 'button',
          config: {
            action: [{ do: 'addRowTo', database: 'd2', values: { title: 'Logged: {{Name}}', pts: '{{Points}}' } }],
          },
        },
        { op: 'addRow', id: 'a', values: { title: 'Fix bug', pts: 5 } },
      ],
    })
    const run = await engine.runButton('d1', 'a', 'btn')
    expect(run.ok).toBe(true)
    const rows = await engine.store.listRows('d2')
    expect(rows.length).toBe(1)
    expect(rows[0]?.values['title']).toBe('Logged: Fix bug')
  })

  it('a button can edit its own row and honor confirmation', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        {
          op: 'addProperty',
          id: 'btn',
          name: 'Done',
          type: 'button',
          config: { confirm: 'Sure?', action: [{ do: 'editThisRow', values: { pts: 0 } }] },
        },
        { op: 'addRow', id: 'a', values: { title: 'Fix bug', pts: 5 } },
      ],
    })
    const declined = await engine.runButton('d1', 'a', 'btn', { confirm: () => false })
    expect(declined.ok).toBe(false)
    expect((await engine.row('d1', 'a'))?.values['pts']).toBe(5)
    const accepted = await engine.runButton('d1', 'a', 'btn', { confirm: () => true })
    expect(accepted.ok).toBe(true)
    expect((await engine.row('d1', 'a'))?.values['pts']).toBe(0)
  })

  it('external actions call the host hook with context', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        {
          op: 'addProperty',
          id: 'btn',
          name: 'Ping',
          type: 'button',
          config: { action: [{ do: 'external', name: 'webhook', payload: { kind: 'ping' } }] },
        },
        { op: 'addRow', id: 'a', values: { title: 'Fix bug' } },
      ],
    })
    const calls: unknown[] = []
    const run = await engine.runButton('d1', 'a', 'btn', {
      external: (name, payload, context) => {
        calls.push({ name, payload, context })
      },
    })
    expect(run.ok).toBe(true)
    expect(calls).toEqual([
      {
        name: 'webhook',
        payload: { kind: 'ping' },
        context: expect.objectContaining({ databaseId: 'd1', rowId: 'a' }),
      },
    ])
  })
})

describe('automations', () => {
  it('runs a rowAdded automation for each new row', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        {
          op: 'addAutomation',
          id: 'au1',
          name: 'Log new',
          trigger: { type: 'rowAdded' },
          action: [{ do: 'addRowTo', database: 'd2', values: { title: 'New: {{Name}}' } }],
        },
      ],
    })
    await engine.edit('d1', { steps: [{ op: 'addRow', id: 'a', values: { title: 'Alpha' } }] })
    await engine.edit('d1', { steps: [{ op: 'addRow', id: 'b', values: { title: 'Beta' } }] })
    const rows = await engine.store.listRows('d2')
    expect(rows.map((r) => r.values['title']).sort()).toEqual(['New: Alpha', 'New: Beta'])
  })

  it('runs a propertyEdited automation only when that property changes', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        {
          op: 'addAutomation',
          id: 'au1',
          name: 'Zeroed',
          trigger: { type: 'propertyEdited', property: 'pts' },
          action: [{ do: 'addRowTo', database: 'd2', values: { title: 'Points changed on {{Name}}' } }],
        },
        { op: 'addRow', id: 'a', values: { title: 'Alpha', pts: 1 } },
      ],
    })
    await engine.edit('d1', { steps: [{ op: 'updateRow', id: 'a', values: { title: 'Alpha 2' } }] })
    expect((await engine.store.listRows('d2')).length).toBe(0)
    await engine.edit('d1', { steps: [{ op: 'updateRow', id: 'a', values: { pts: 9 } }] })
    expect((await engine.store.listRows('d2')).length).toBe(1)
  })

  it('a disabled automation does not run, and a loop stops at the depth cap', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        {
          op: 'addAutomation',
          id: 'off',
          name: 'Off',
          trigger: { type: 'rowAdded' },
          action: [{ do: 'addRowTo', database: 'd2', values: { title: 'nope' } }],
          enabled: false,
        },
        {
          op: 'addAutomation',
          id: 'loop',
          name: 'Loop',
          trigger: { type: 'rowAdded' },
          action: [{ do: 'addRowTo', database: 'd1', values: { title: 'again' } }],
        },
      ],
    })
    await engine.edit('d1', { steps: [{ op: 'addRow', id: 'a', values: { title: 'Alpha' } }] })
    expect((await engine.store.listRows('d2')).length).toBe(0)
    // The loop adds rows until the depth cap stops it (never unbounded).
    const count = (await engine.store.listRows('d1')).length
    expect(count).toBeGreaterThan(1)
    expect(count).toBeLessThan(10)
  })

  it("runAutomation runs a recurring automation on the host scheduler's call", async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        {
          op: 'addAutomation',
          id: 'au1',
          name: 'Daily',
          trigger: { type: 'recurring', every: 'day' },
          action: [{ do: 'addRowTo', database: 'd2', values: { title: 'Daily tick' } }],
        },
      ],
    })
    const miss = await engine.runAutomation('d1', 'nope')
    expect(miss.ok).toBe(false)
    const run = await engine.runAutomation('d1', 'au1')
    expect(run.ok).toBe(true)
    expect((await engine.store.listRows('d2')).map((r) => r.values['title'])).toEqual(['Daily tick'])
  })
})

describe('templates', () => {
  it('creates a row from a template with its values, explicit values winning', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [
        { op: 'addTemplate', id: 'tpl1', name: 'Bug', values: { title: 'Untitled bug', pts: 3 } },
        { op: 'addRow', id: 'a', templateId: 'tpl1' },
        { op: 'addRow', id: 'b', templateId: 'tpl1', values: { title: 'Crash on save' } },
      ],
    })
    const a = await engine.row('d1', 'a')
    const b = await engine.row('d1', 'b')
    expect(a?.values).toMatchObject({ title: 'Untitled bug', pts: 3 })
    expect(b?.values).toMatchObject({ title: 'Crash on save', pts: 3 })
  })

  it('updates and removes templates and refuses an unknown template', async () => {
    const { engine } = await setup()
    await engine.edit('d1', { steps: [{ op: 'addTemplate', id: 'tpl1', name: 'Bug', values: { pts: 1 } }] })
    await engine.edit('d1', { steps: [{ op: 'updateTemplate', id: 'tpl1', changes: { name: 'Bug report' } }] })
    let schema = await engine.schema('d1')
    expect(schema.schema.templates[0]?.name).toBe('Bug report')
    const bad = await engine.edit('d1', { steps: [{ op: 'addRow', templateId: 'gone' }] })
    expect(bad.ok).toBe(false)
    await engine.edit('d1', { steps: [{ op: 'removeTemplate', id: 'tpl1' }] })
    schema = await engine.schema('d1')
    expect(schema.schema.templates).toEqual([])
  })

  it('instantiateTemplate adds the row and stamps lastRunAt, and fails on an unknown template', async () => {
    const { engine } = await setup()
    await engine.edit('d1', {
      steps: [{ op: 'addTemplate', id: 'tpl1', name: 'Bug', values: { title: 'Untitled bug', pts: 3 } }],
    })
    const miss = await engine.instantiateTemplate('d1', 'gone')
    expect(miss.ok).toBe(false)
    expect(miss.rowId).toBeUndefined()
    const made = await engine.instantiateTemplate('d1', 'tpl1')
    expect(made.ok).toBe(true)
    if (!made.ok || !made.rowId) return
    const row = await engine.row('d1', made.rowId)
    expect(row?.values).toMatchObject({ title: 'Untitled bug', pts: 3 })
    const schema = await engine.schema('d1')
    expect(typeof schema.schema.templates[0]?.lastRunAt).toBe('number')
  })
})
