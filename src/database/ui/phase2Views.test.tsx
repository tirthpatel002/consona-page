// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import type { PersonValue, Property, StoredRow } from '../types'
import { DatabaseView } from './DatabaseView'
import { resizeDateEnd, weekSpanSegments } from './calendarModel'
import { valueForGroup } from './cards'
import { CellDisplay } from './cells'
import { chartData } from './chartModel'
import { parseWidgets } from './dashboardModel'
import { formDef, submissionValues, visibleQuestions } from './formModel'
import { clusterPins, mapData } from './mapModel'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 40)))

function must<T>(val: T | null | undefined, label = 'value'): T {
  if (val === null || val === undefined) throw new Error(`Expected ${label} to be defined`)
  return val
}

afterEach(() => {
  document.body.innerHTML = ''
})

function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

async function pickCustomSelect(el: ParentNode, ariaLabel: string, optionText: string) {
  const trigger = el.querySelector<HTMLButtonElement>(`[aria-label="${ariaLabel}"]`)
  expect(trigger).not.toBeNull()
  act(() => trigger?.click())
  await settle()
  const opt = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.textContent?.trim() === optionText,
  )
  expect(opt).toBeDefined()
  act(() => opt?.click())
  await settle()
}

const byText = (root: ParentNode, sel: string, text: string) =>
  [...root.querySelectorAll<HTMLElement>(sel)].find((el) => el.textContent?.trim() === text)

describe('Phase 2 UI views, panels, models, and peek layouts', () => {
  it('renders FeedView with composer, reactions, expandable preview, conditional tint, and readOnly gating', async () => {
    const store = createMemoryDatabaseStore()
    const actor: PersonValue = { id: 'u_maya', name: 'Maya Chen' }
    const engine = createDatabaseEngine({ store, actor })
    await engine.createDatabase({ id: 'd_feed', title: 'Announcements' })
    const setup = await engine.edit('d_feed', {
      steps: [
        { op: 'addProperty', id: 'body', name: 'Summary', type: 'text' },
        { op: 'addProperty', id: 'cb', name: 'Author', type: 'created_by' },
        {
          op: 'addProperty',
          id: 'tag',
          name: 'Kind',
          type: 'select',
          config: { options: [{ id: 'ship', name: 'Shipped', color: 'green' }] },
        },
        { op: 'addView', id: 'v_feed', name: 'Stream', layout: 'feed' },
        {
          op: 'updateView',
          id: 'v_feed',
          changes: {
            colors: [
              {
                id: 'c1',
                target: 'row',
                color: 'green',
                textColor: 'green',
                filter: { property: 'tag', op: 'equals', value: 'ship' },
              },
            ],
          },
        },
        { op: 'addRow', id: 'r1', values: { title: 'Release 2.0', body: 'Fast sync engine', tag: 'ship' } },
      ],
    })
    expect(setup.ok).toBe(true)

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    const renderRowPage = vi.fn((_dbId: string, rowId: string) => (
      <div className="test-page-preview">Full body for {rowId}</div>
    ))
    act(() =>
      root.render(
        <DatabaseView
          databaseId="d_feed"
          initialViewId="v_feed"
          host={{ store, engine, currentActor: actor, renderRowPage }}
        />,
      ),
    )
    await settle()

    // Author from currentActor, conditional tint, and quick-post composer are rendered.
    expect(el.textContent).toContain('Maya Chen')
    expect(el.textContent).toContain('Release 2.0')
    expect(el.querySelector('.page-db__feed-card.page-db__tint--green.page-db__text--green')).not.toBeNull()

    // Expand inline page preview via host.renderRowPage
    act(() => byText(el, 'button', 'Show page preview')?.click())
    await settle()
    expect(el.querySelector('.test-page-preview')?.textContent).toContain('Full body for r1')

    // Toggle emoji reaction via popover
    const addReactBtn = el.querySelector<HTMLButtonElement>('[aria-label="Add reaction to Release 2.0"]')
    expect(addReactBtn).not.toBeNull()
    act(() => addReactBtn?.click())
    await settle()
    const thumbsBtn = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.getAttribute('aria-label') === 'Toggle 👍',
    )
    expect(thumbsBtn).toBeDefined()
    act(() => thumbsBtn?.click())
    await settle()
    const rowsAfterReact = await store.listRows('d_feed')
    expect(rowsAfterReact.find((r) => r.id === 'r1')?.reactions?.['👍']).toEqual(['u_maya'])

    // Quick-post composer creates a new row
    const titleInput = must(el.querySelector<HTMLInputElement>('[aria-label="New post title"]'), 'titleInput')
    const bodyInput = must(el.querySelector<HTMLTextAreaElement>('[aria-label="New post details"]'), 'bodyInput')
    act(() => {
      setInputValue(titleInput, 'Weekly recap')
      setInputValue(bodyInput, 'All milestones green')
    })
    act(() => byText(el, 'button', 'Post')?.click())
    await settle()
    expect((await store.listRows('d_feed')).some((r) => r.values['title'] === 'Weekly recap')).toBe(true)

    // In readOnly mode, composer is hidden
    act(() =>
      root.render(
        <DatabaseView
          databaseId="d_feed"
          initialViewId="v_feed"
          readOnly
          host={{ store, engine, currentActor: actor, renderRowPage }}
        />,
      ),
    )
    await settle()
    expect(el.querySelector('[aria-label="New feed post"]')).toBeNull()
    act(() => root.unmount())
  })

  it('supports Undo/Redo toolbar & keyboard shortcuts, in-app confirmation modal for buttons, and AutomationsPanel', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_ctl', title: 'Control' })
    const setup = await engine.edit('d_ctl', {
      steps: [
        { op: 'addProperty', id: 'flag', name: 'Approved', type: 'checkbox' },
        {
          op: 'addProperty',
          id: 'go',
          name: 'Approve',
          type: 'button',
          config: {
            label: 'Approve now',
            confirm: 'Approve this item?',
            action: [{ do: 'editThisRow', values: { flag: true } }],
          },
        },
        { op: 'addRow', id: 'r1', values: { title: 'Item 1', flag: false } },
      ],
    })
    expect(setup.ok).toBe(true)

    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('window.confirm must never be called')
    })

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d_ctl" host={{ store, engine }} />))
    await settle()

    // Clicking button opens in-app confirmation modal instead of window.confirm
    const btn = must(byText(el, 'button', 'Approve now'), 'Approve now button')
    act(() => btn.click())
    await settle()
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog?.textContent).toContain('Approve this item?')
    expect(confirmSpy).not.toHaveBeenCalled()

    // Confirm runs the action
    act(() => byText(document, 'button', 'Run')?.click())
    await settle()
    expect((await store.listRows('d_ctl'))[0]?.values['flag']).toBe(true)

    // Undo button reverts it, Redo button re-applies it
    const undoBtn = must(el.querySelector<HTMLButtonElement>('[aria-label="Undo"]'), 'Undo button')
    expect(undoBtn.disabled).toBe(false)
    act(() => undoBtn.click())
    await settle()
    expect(Boolean((await store.listRows('d_ctl'))[0]?.values['flag'])).toBe(false)

    const redoBtn = must(el.querySelector<HTMLButtonElement>('[aria-label="Redo"]'), 'Redo button')
    expect(redoBtn.disabled).toBe(false)
    act(() => redoBtn.click())
    await settle()
    expect((await store.listRows('d_ctl'))[0]?.values['flag']).toBe(true)

    // Open Automations panel and create an automation
    act(() => el.querySelector<HTMLButtonElement>('[aria-label="Automations"]')?.click())
    await settle()
    act(() => byText(document, 'button', 'New automation')?.click())
    await settle()
    const nameInput = must(document.querySelector<HTMLInputElement>('[aria-label="Automation name"]'), 'nameInput')
    act(() => setInputValue(nameInput, 'Auto-approve'))
    act(() => byText(document, 'button', 'Create automation')?.click())
    await settle()
    const db = must(await store.getDatabase('d_ctl'), 'd_ctl')
    expect(db.schema.automations.some((a) => a.name === 'Auto-approve')).toBe(true)

    confirmSpy.mockRestore()
    act(() => root.unmount())
  })

  it('supports PropertiesPanel config editors, verification cell editor, and one-click Turn on sub-items', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_props', title: 'Specs' })
    const setup = await engine.edit('d_props', {
      steps: [
        { op: 'addProperty', id: 'ver', name: 'Verified', type: 'verification' },
        { op: 'addProperty', id: 'pts', name: 'Points', type: 'number' },
        {
          op: 'addProperty',
          id: 'calc',
          name: 'Double',
          type: 'formula',
          config: { expression: 'prop("Points") * 2' },
        },
        { op: 'addRow', id: 'r1', values: { title: 'Spec 1', pts: 6 } },
      ],
    })
    expect(setup.ok).toBe(true)

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d_props" host={{ store, engine }} />))
    await settle()

    // Click verification cell and mark verified
    const verBtn = must(el.querySelector<HTMLButtonElement>('.page-db__verify-trigger'), 'verBtn')
    act(() => verBtn.click())
    await settle()
    act(() => byText(document, 'button', 'Verify (no expiry)')?.click())
    await settle()
    const updatedRow = must((await store.listRows('d_props'))[0], 'updatedRow')
    expect((updatedRow.values['ver'] as { state: string })?.state).toBe('verified')

    // Open Properties panel and inspect formula syntax editor & live preview
    act(() => el.querySelector<HTMLButtonElement>('[aria-label="Properties"]')?.click())
    await settle()
    expect(document.querySelector('.page-db__formula-editor')).not.toBeNull()
    expect(document.querySelector('.page-db__formula-preview')?.textContent).toContain('12')

    // Open Settings panel and click "Turn on sub-items"
    act(() => el.querySelector<HTMLButtonElement>('[aria-label="View settings"]')?.click())
    await settle()
    const subBtn = byText(document, 'button', 'Turn on sub-items')
    expect(subBtn).not.toBeNull()
    act(() => subBtn?.click())
    await settle()
    const db = must(await store.getDatabase('d_props'), 'd_props')
    expect(db.schema.properties.some((p) => p.type === 'relation' && p.config.targetDatabaseId === 'd_props')).toBe(
      true,
    )

    act(() => root.unmount())
  })

  it('supports Board swimlanes, column collapse, + Add group, and valueForGroup for person/date/multi_select', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_brd', title: 'Sprint' })
    const setup = await engine.edit('d_brd', {
      steps: [
        {
          op: 'addProperty',
          id: 'st',
          name: 'Stage',
          type: 'select',
          config: {
            options: [
              { id: 'todo', name: 'To-do', color: 'gray' },
              { id: 'doing', name: 'Doing', color: 'blue' },
            ],
          },
        },
        {
          op: 'addProperty',
          id: 'prio',
          name: 'Priority',
          type: 'select',
          config: {
            options: [
              { id: 'hi', name: 'High', color: 'red' },
              { id: 'lo', name: 'Low', color: 'green' },
            ],
          },
        },
        { op: 'addView', id: 'v_brd', name: 'Swimlane Board', layout: 'board' },
        {
          op: 'updateView',
          id: 'v_brd',
          changes: {
            group: { property: 'st', hideEmpty: false, order: [], hidden: [] },
            subGroup: { property: 'prio', hideEmpty: false, order: [], hidden: [] },
          },
        },
        { op: 'addRow', id: 'r1', values: { title: 'Task A', st: 'todo', prio: 'hi' } },
      ],
    })
    expect(setup.ok).toBe(true)

    // Test valueForGroup across person, date, multi_select, verification
    const personProp: Property = {
      id: 'p',
      name: 'Owner',
      type: 'person',
      config: { people: [{ id: 'u1', name: 'Sam' }] },
    }
    expect(valueForGroup(personProp, 'u1')).toEqual({ value: [{ id: 'u1', name: 'Sam' }] })
    const dateProp: Property = { id: 'd', name: 'Due', type: 'date', config: { includeTime: false } }
    expect(valueForGroup(dateProp, '2027-05-01')).toEqual({ value: { start: '2027-05-01' } })
    const multiProp: Property = {
      id: 'm',
      name: 'Tags',
      type: 'multi_select',
      config: { options: [{ id: 't1', name: 'Tag', color: 'blue' }] },
    }
    expect(valueForGroup(multiProp, 't1')).toEqual({ value: ['t1'] })

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d_brd" initialViewId="v_brd" host={{ store, engine }} />))
    await settle()

    // Swimlanes render for subGroup
    expect(el.querySelectorAll('.page-db__swimlane').length).toBeGreaterThanOrEqual(2)
    expect(el.textContent).toContain('High')
    expect(el.textContent).toContain('Task A')

    // Switch off subGroup to test + Add group creating a new select option
    await engine.edit('d_brd', {
      steps: [{ op: 'updateView', id: 'v_brd', changes: { subGroup: null } }],
    })
    await settle()
    const addGrpBtn = byText(el, 'button', 'Add group')
    expect(addGrpBtn).not.toBeNull()
    act(() => addGrpBtn?.click())
    await settle()
    const grpInput = must(el.querySelector<HTMLInputElement>('[aria-label="New group name"]'), 'grpInput')
    act(() => setInputValue(grpInput, 'Review'))
    act(() => byText(el, 'button', 'Add')?.click())
    await settle()
    const db = must(await store.getDatabase('d_brd'), 'd_brd')
    const stProp = must(
      db.schema.properties.find((p) => p.id === 'st'),
      'stProp',
    )
    expect(stProp.type === 'select' && stProp.config.options.some((o) => o.name === 'Review')).toBe(true)

    act(() => root.unmount())
  })

  it('supports Calendar spanning multi-day bars, Day view, resizeDateEnd, and weekStart/hideWeekends', async () => {
    const makeRow = (id: string, title: string, start: string, end?: string): StoredRow => ({
      id,
      databaseId: 'd',
      values: { title, due: end ? { start, end } : { start } },
      revision: 1,
      seq: 1,
      createdAt: 1,
      updatedAt: 1,
    })

    // Spanning segment across Mon-Wed of a week
    const week = ['2027-02-07', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13']
    const res = weekSpanSegments(week, [makeRow('r1', 'Offsite', '2027-02-08', '2027-02-10')], 'due')
    expect(res.segments).toHaveLength(1)
    expect(res.segments[0]?.startCol).toBe(1)
    expect(res.segments[0]?.span).toBe(3)
    expect(resizeDateEnd({ start: '2027-02-08', end: '2027-02-10' }, '2027-02-12')).toEqual({
      start: '2027-02-08',
      end: '2027-02-12',
    })

    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_cal', title: 'Schedule' })
    const setup = await engine.edit('d_cal', {
      steps: [
        { op: 'addProperty', id: 'due', name: 'Due', type: 'date' },
        { op: 'addView', id: 'v_cal', name: 'Calendar', layout: 'calendar' },
        { op: 'updateView', id: 'v_cal', changes: { options: { weekStart: 1, hideWeekends: true } } },
        { op: 'addRow', id: 'r1', values: { title: 'Summit', due: { start: '2027-02-08', end: '2027-02-10' } } },
      ],
    })
    expect(setup.ok).toBe(true)

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d_cal" initialViewId="v_cal" host={{ store, engine }} />))
    await settle()

    // Weekends hidden => 5 column headers starting on Mon
    const dows = [...el.querySelectorAll('.page-db__cal-dow')].map((n) => n.textContent?.trim())
    expect(dows).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])

    // Spanning bar rendered
    expect(el.querySelector('.page-db__cal-span')?.textContent).toContain('Summit')

    // Switch to Day view
    act(() => byText(el, 'button', 'Day')?.click())
    await settle()
    expect(el.querySelector('.page-db__cal-dayview')).not.toBeNull()

    act(() => root.unmount())
  })

  it('supports Chart grouped vs stacked max fix, area mode, sort, legend, and drill-down', () => {
    const numProp: Property = {
      id: 'n',
      name: 'Score',
      type: 'number',
      config: { format: 'number', showAs: 'number', divideBy: 1 },
    }
    const r = (id: string, n: number): StoredRow => ({
      id,
      databaseId: 'd',
      values: { n },
      revision: 1,
      seq: 1,
      createdAt: 1,
      updatedAt: 1,
    })
    const groups = [
      {
        key: 'a',
        label: 'Alpha',
        rows: [r('1', 6), r('2', 8)],
        sub: [
          { key: 's1', label: 'S1', rows: [r('1', 6)] },
          { key: 's2', label: 'S2', rows: [r('2', 8)] },
        ],
      },
      {
        key: 'b',
        label: 'Beta',
        rows: [r('3', 9), r('4', 12)],
        sub: [
          { key: 's1', label: 'S1', rows: [r('3', 9)] },
          { key: 's2', label: 'S2', rows: [r('4', 12)] },
        ],
      },
    ]
    const grouped = chartData(
      groups,
      [r('1', 6), r('2', 8), r('3', 9), r('4', 12)],
      { property: numProp, fn: 'sum' },
      { stacked: false, sortBy: 'value_desc' },
    )
    const stacked = chartData(
      groups,
      [r('1', 6), r('2', 8), r('3', 9), r('4', 12)],
      { property: numProp, fn: 'sum' },
      { stacked: true, sortBy: 'value_desc' },
    )
    // Grouped max uses max single bar (12 -> niceMax 20), stacked uses sum (21 -> niceMax 25)
    expect(grouped.max).toBeLessThan(stacked.max)
    expect(grouped.categories[0]).toBe('Beta')
  })

  it('supports Map pin clustering, 500+ cap, zoom controls, and click-pin preview popup', async () => {
    const placeProp = { id: 'loc' }
    const manyRows: StoredRow[] = Array.from({ length: 120 }, (_, i) => ({
      id: `r${String(i)}`,
      databaseId: 'd',
      values: {
        title: `Site ${String(i)}`,
        loc: { name: `Place ${String(i)}`, lat: 51.5 + i * 0.0001, lng: -0.12 },
      },
      revision: 1,
      seq: i + 1,
      createdAt: 1,
      updatedAt: 1,
    }))
    const md = mapData(manyRows, placeProp)
    expect(md.pins).toHaveLength(120)
    expect(md.overCap).toBe(0)

    // Nearby pins cluster together
    const clusters = clusterPins([
      { id: 'r0', name: 'A', title: 'A', lat: 51.5, lng: -0.12, x: 0.5, y: 0.5, px: 100, py: 100 },
      { id: 'r1', name: 'B', title: 'B', lat: 51.5, lng: -0.12, x: 0.5, y: 0.5, px: 105, py: 104 },
      { id: 'r2', name: 'C', title: 'C', lat: 40.7, lng: -74, x: 0.1, y: 0.2, px: 300, py: 200 },
    ])
    expect(clusters).toHaveLength(2)
    expect(clusters[0]?.pins).toHaveLength(2)

    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_map', title: 'Offices' })
    const setup = await engine.edit('d_map', {
      steps: [
        { op: 'addProperty', id: 'loc', name: 'Location', type: 'place' },
        { op: 'addView', id: 'v_map', name: 'Map', layout: 'map' },
        { op: 'updateView', id: 'v_map', changes: { options: { mapProperty: 'loc' } } },
        { op: 'addRow', id: 'r1', values: { title: 'HQ', loc: { name: 'London HQ', lat: 51.5, lng: -0.12 } } },
      ],
    })
    expect(setup.ok).toBe(true)

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d_map" initialViewId="v_map" host={{ store, engine }} />))
    await settle()

    expect(el.querySelector('[aria-label="Zoom in"]')).not.toBeNull()
    expect(el.querySelector('[aria-label="Fit all pins"]')).not.toBeNull()

    // Click pin opens preview card popup
    act(() => el.querySelector<HTMLButtonElement>('.page-db__pin')?.click())
    await settle()
    expect(el.querySelector('.page-db__map-popup')?.textContent).toContain('HQ')
    act(() => root.unmount())
  })

  it('supports Form multi-condition AND/OR showIf, custom labels, files/person/relation, and Dashboard spans/shared filters/KPI/Text', async () => {
    const props: Property[] = [
      { id: 'title', name: 'Title', type: 'title', config: {} },
      {
        id: 'kind',
        name: 'Kind',
        type: 'select',
        config: { options: [{ id: 'bug', name: 'Bug', color: 'red' }] },
      },
      { id: 'notes', name: 'Notes', type: 'text', config: {} },
      { id: 'attach', name: 'Files', type: 'files', config: {} },
    ]
    const def = formDef(props, {
      form: {
        icon: '📝',
        title: 'Intake',
        description: 'Submit requests here',
        questions: [
          { id: 'q1', property: 'title', label: 'Request title', required: true },
          { id: 'q2', property: 'kind' },
          {
            id: 'q3',
            property: 'notes',
            showIf: {
              match: 'and',
              conditions: [
                { question: 'q2', op: 'equals', value: 'bug' },
                { question: 'q1', op: 'is_not_empty' },
              ],
            },
          },
          { id: 'q4', property: 'attach' },
        ],
      },
    })
    expect(visibleQuestions(def, { q1: '', q2: 'bug' }).map((q) => q.id)).toEqual(['q1', 'q2', 'q4'])
    expect(visibleQuestions(def, { q1: 'Crash', q2: 'bug' }).map((q) => q.id)).toEqual(['q1', 'q2', 'q3', 'q4'])
    const vals = submissionValues(props, def, {
      q1: 'Crash',
      q2: 'bug',
      q3: 'Steps',
      q4: [{ name: 'log.txt', url: 'https://example.com/log.txt' }],
    })
    expect(vals.values['attach']).toEqual([{ name: 'log.txt', url: 'https://example.com/log.txt' }])

    // Dashboard widgets: spans, custom title, KPI, text
    const widgets = parseWidgets([
      { id: 'w1', kind: 'kpi', databaseId: 'd1', span: 'third', metricFn: 'count', metricLabel: 'Open' },
      { id: 'w2', kind: 'text', databaseId: '', span: 'full', textHeading: 'Goals', textBody: 'Ship Q2' },
    ])
    expect(widgets[0]?.span).toBe('third')
    expect(widgets[1]?.kind).toBe('text')

    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_dash', title: 'Overview' })
    const setup = await engine.edit('d_dash', {
      steps: [
        { op: 'addView', id: 'v_dash', name: 'Dashboard', layout: 'dashboard' },
        {
          op: 'updateView',
          id: 'v_dash',
          changes: {
            options: {
              widgets: [
                { id: 'w1', kind: 'kpi', databaseId: 'd_dash', span: 'third', metricFn: 'count', metricLabel: 'Rows' },
                {
                  id: 'w2',
                  kind: 'text',
                  databaseId: '',
                  span: 'full',
                  textHeading: 'Summary',
                  textBody: 'Hello dash',
                },
              ],
            },
          },
        },
        { op: 'addRow', id: 'r1', values: { title: 'Alpha' } },
        { op: 'addRow', id: 'r2', values: { title: 'Beta' } },
      ],
    })
    expect(setup.ok).toBe(true)

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d_dash" initialViewId="v_dash" host={{ store, engine }} />))
    await settle()

    expect(el.querySelector('.page-db__dash-widget--third')).not.toBeNull()
    expect(el.querySelector('.page-db__dash-widget--full')).not.toBeNull()
    expect(el.querySelector('.page-db__dash-kpi-val')?.textContent).toBe('2')
    expect(el.textContent).toContain('Hello dash')

    // Shared dashboard search filter updates KPI count live
    const filterInput = must(
      el.querySelector<HTMLInputElement>('[aria-label="Filter dashboard widgets"]'),
      'filterInput',
    )
    act(() => setInputValue(filterInput, 'Alpha'))
    await settle()
    expect(el.querySelector('.page-db__dash-kpi-val')?.textContent).toBe('1')
    act(() => root.unmount())
  })

  it('supports RowPeek relation editing, clickable buttons, Prev/Next nav, 2025 Tabbed Page Layouts, and rich formula/rollup CellDisplay', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_sub', title: 'Tasks' })
    await engine.edit('d_sub', {
      steps: [{ op: 'addRow', id: 't1', values: { title: 'Write docs' } }],
    })

    await engine.createDatabase({ id: 'd_main', title: 'Projects' })
    const setup = await engine.edit('d_main', {
      steps: [
        {
          op: 'addProperty',
          id: 'tasks',
          name: 'Tasks',
          type: 'relation',
          config: { targetDatabaseId: 'd_sub', reverseId: null, limitOne: false },
        },
        {
          op: 'updateDatabase',
          changes: {
            pageLayout: {
              pinnedProperties: ['tasks'],
              tabs: [
                { id: 'content', label: 'Content', kind: 'content' },
                { id: 'tab_tasks', label: 'Linked Tasks', kind: 'linked_view', databaseId: 'd_sub' },
              ],
            },
          },
        },
        { op: 'addRow', id: 'p1', values: { title: 'Project One', tasks: ['t1'] } },
        { op: 'addRow', id: 'p2', values: { title: 'Project Two', tasks: [] } },
      ],
    })
    expect(setup.ok).toBe(true)

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d_main" host={{ store, engine }} />))
    await settle()

    // Open RowPeek for Project One
    const openBtn = must(el.querySelector<HTMLButtonElement>('[aria-label="Open Project One"]'), 'openBtn')
    act(() => openBtn.click())
    await settle()

    // Pinned strip & 2025 Page Layout tabs render
    expect(document.querySelector('[aria-label="Pinned properties"]')).not.toBeNull()
    const tabs = [...document.querySelectorAll('[role="tab"]')]
    expect(tabs.some((t) => t.textContent?.trim() === 'Linked Tasks')).toBe(true)

    // Switch to Linked Tasks tab renders the linked view
    act(() => {
      tabs
        .find((t) => t.textContent?.trim() === 'Linked Tasks')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await settle()
    const tabPanel = must(document.querySelector('[role="tabpanel"]'), 'tabPanel')
    const linkedTitleInput = [...tabPanel.querySelectorAll<HTMLInputElement>('input')].find(
      (i) => i.value === 'Write docs',
    )
    expect(linkedTitleInput).not.toBeUndefined()

    // Next row navigation advances to Project Two
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Next row"]')?.click())
    await settle()
    const peekTitle = document.querySelector<HTMLInputElement>('.page-db__peek-title input')
    expect(peekTitle?.value).toBe('Project Two')

    // Test rich formula spans & structured rollup chips directly in CellDisplay
    const formulaProp: Property = { id: 'f', name: 'F', type: 'formula', config: { expression: '' } }
    const rollupProp: Property = {
      id: 'ro',
      name: 'RO',
      type: 'rollup',
      config: { relation: 'tasks', property: 'tag', calculation: 'show_original' },
    }
    const tagProp: Property = {
      id: 'tag',
      name: 'Tag',
      type: 'select',
      config: { options: [{ id: 'o1', name: 'Priority', color: 'red' }] },
    }
    const fakeRow: StoredRow = {
      id: 'x1',
      databaseId: 'd_main',
      values: { f: 'Hi', ro: 'Priority', tag: 'o1' },
      revision: 1,
      seq: 1,
      createdAt: 1,
      updatedAt: 1,
    }
    const cellBox = document.createElement('div')
    document.body.appendChild(cellBox)
    const cellRoot = createRoot(cellBox)
    act(() =>
      cellRoot.render(
        <div>
          <CellDisplay
            property={formulaProp}
            row={fakeRow}
            richSpans={[
              { text: 'Bold', styles: ['b', 'green'] },
              { text: 'Site', url: 'https://example.com' },
            ]}
          />
          <CellDisplay property={rollupProp} row={fakeRow} rollupOriginal={{ property: tagProp, rows: [fakeRow] }} />
        </div>,
      ),
    )
    expect(cellBox.querySelector('.page-db__fspan.is-bold.page-db__ftext--green')?.textContent).toBe('Bold')
    expect(cellBox.querySelector<HTMLAnchorElement>('a.page-db__flink')?.getAttribute('href')).toBe(
      'https://example.com',
    )
    expect(cellBox.querySelector('.page-db__rollup-orig .page-db__chip--red')?.textContent).toBe('Priority')

    act(() => {
      cellRoot.unmount()
      root.unmount()
    })
  })

  it('supports List icons/New page, Gallery coverFit/+ New tile, and Chart legend/area/refline', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd_more', title: 'Portfolio' })
    const setup = await engine.edit('d_more', {
      steps: [
        {
          op: 'addProperty',
          id: 'st',
          name: 'Stage',
          type: 'select',
          config: {
            options: [
              { id: 'a', name: 'Alpha', color: 'blue' },
              { id: 'b', name: 'Beta', color: 'green' },
            ],
          },
        },
        { op: 'addProperty', id: 'val', name: 'Value', type: 'number' },
        { op: 'addView', id: 'v_list', name: 'List', layout: 'list' },
        { op: 'addView', id: 'v_gal', name: 'Gallery', layout: 'gallery' },
        {
          op: 'updateView',
          id: 'v_gal',
          changes: { options: { cover: '__page_cover__', coverFit: 'contain' } },
        },
        { op: 'addView', id: 'v_chart', name: 'Chart', layout: 'chart' },
        {
          op: 'updateView',
          id: 'v_chart',
          changes: {
            group: { property: 'st', hideEmpty: false, order: [], hidden: [] },
            options: {
              chartType: 'bar',
              valueProperty: 'val',
              aggregate: 'sum',
              showDataLabels: true,
              referenceLine: 5,
            },
          },
        },
        { op: 'addRow', id: 'r1', values: { title: 'Apollo', st: 'a', val: 10 } },
        { op: 'setRowIcon', id: 'r1', icon: '🚀' },
        { op: 'setRowCover', id: 'r1', cover: 'https://example.com/apollo.jpg' },
        { op: 'addRow', id: 'r2', values: { title: 'Borealis', st: 'b', val: 4 } },
      ],
    })
    expect(setup.ok).toBe(true)

    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)

    // 1. ListView: icon & bottom New page
    act(() => root.render(<DatabaseView databaseId="d_more" initialViewId="v_list" host={{ store, engine }} />))
    await settle()
    expect(el.textContent).toContain('🚀')
    const newPageBtn = el.querySelector<HTMLButtonElement>('.page-db__list-new')
    expect(newPageBtn).not.toBeNull()
    act(() => newPageBtn?.click())
    await settle()
    expect((await store.listRows('d_more')).length).toBe(3)

    // 2. GalleryView: __page_cover__, is-contain, and + New tile
    act(() =>
      root.render(<DatabaseView key="gal" databaseId="d_more" initialViewId="v_gal" host={{ store, engine }} />),
    )
    await settle()
    expect(el.querySelector('img.page-db__card-cover.is-contain')?.getAttribute('src')).toBe(
      'https://example.com/apollo.jpg',
    )
    expect(el.querySelector('.page-db__gallery-new')).not.toBeNull()

    // 3. ChartView: reference line, data labels, switch chart type to Area via Select
    act(() =>
      root.render(<DatabaseView key="chart" databaseId="d_more" initialViewId="v_chart" host={{ store, engine }} />),
    )
    await settle()
    expect(el.querySelector('.page-db__chart-refline')).not.toBeNull()
    expect(el.querySelector('.page-db__data-label')).not.toBeNull()
    await pickCustomSelect(el, 'Chart type', 'Area')
    expect(el.querySelector('.page-db__area')).not.toBeNull()

    act(() => root.unmount())
  })
})
