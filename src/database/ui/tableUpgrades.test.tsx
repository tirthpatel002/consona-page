// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { makeProperty } from '../schema'
import { DatabaseView } from './DatabaseView'
import { minColumnWidth } from './model'
import { calcText } from './views'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 40)))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('table header sizing and formatted calculations', () => {
  it('enforces header-aware minimum widths for short and typed columns', () => {
    expect(minColumnWidth(makeProperty('Approved', 'checkbox', undefined, 'app'))).toBeGreaterThanOrEqual(96)
    expect(minColumnWidth(makeProperty('Hours', 'number', undefined, 'hrs'))).toBeGreaterThanOrEqual(76)
    expect(minColumnWidth(makeProperty('Cost', 'number', undefined, 'cst'))).toBeGreaterThanOrEqual(72)
    expect(minColumnWidth(makeProperty('Owner', 'person', undefined, 'own'))).toBeGreaterThanOrEqual(140)
    expect(minColumnWidth(makeProperty('Stage', 'select', undefined, 'stg'))).toBeGreaterThanOrEqual(120)
    expect(minColumnWidth(makeProperty('Run', 'button', undefined, 'btn'))).toBeGreaterThanOrEqual(110)
  })

  it('formats currency/percent calculations and appends days to date_range', () => {
    const budget = makeProperty('Budget', 'number', { format: 'dollar', showAs: 'number', divideBy: 1 }, 'b')
    const pct = makeProperty('Share', 'number', { format: 'percent', showAs: 'number', divideBy: 1 }, 'p')
    const due = makeProperty('Due', 'date', undefined, 'd')
    expect(calcText('sum', 12450, budget)).toBe('$12,450')
    expect(calcText('average', 42.5, pct)).toBe('42.5%')
    expect(calcText('count', 5, budget)).toBe('5')
    expect(calcText('date_range', 14, due)).toBe('14 days')
  })
})

describe('table view upgrades', () => {
  async function mountRichTable() {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'targets', title: 'Targets' })
    await engine.edit('targets', {
      steps: [
        { op: 'addProperty', id: 'score', name: 'Score', type: 'number' },
        { op: 'addRow', id: 't1', values: { title: 'Target A', score: 10 } },
      ],
    })

    await engine.createDatabase({ id: 'main', title: 'Projects' })
    await engine.edit('main', {
      steps: [
        {
          op: 'addProperty',
          id: 'stage',
          name: 'Stage',
          type: 'select',
          config: { options: [{ id: 's1', name: 'Build', color: 'blue' }] },
        },
        {
          op: 'addProperty',
          id: 'budget',
          name: 'Budget',
          type: 'number',
          config: { format: 'dollar', showAs: 'number', divideBy: 1 },
        },
        { op: 'addProperty', id: 'notes', name: 'Notes', type: 'text' },
        {
          op: 'addProperty',
          id: 'calc',
          name: 'Double',
          type: 'formula',
          config: { expression: 'prop("Budget") * 2', resultType: 'number' },
        },
        {
          op: 'addProperty',
          id: 'rel',
          name: 'Links',
          type: 'relation',
          config: { targetDatabaseId: 'targets', reverseId: null, limitOne: false },
        },
        {
          op: 'addProperty',
          id: 'roll',
          name: 'Avg score',
          type: 'rollup',
          config: { relation: 'rel', property: 'score', calculation: 'average' },
        },
        {
          op: 'addRow',
          id: 'r1',
          values: {
            title: 'Data Platform Cutover Plan',
            stage: 's1',
            budget: 1500,
            notes: 'A long descriptive note that wraps across multiple lines when wrapping is enabled',
            rel: ['t1'],
          },
        },
        {
          op: 'addRow',
          id: 'r2',
          values: { title: 'Search Rebuild', stage: 's1', budget: 2500, notes: 'Second note', rel: ['t1'] },
        },
      ],
    })
    const viewId = (await store.getDatabase('main'))?.schema.views[0]?.id ?? ''
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="main" host={{ store, engine }} />))
    await settle()
    return { el, store, engine, viewId, unmount: () => act(() => root.unmount()) }
  }

  it('shows original icons for formula, rollup, and relation headers instead of derived types', async () => {
    const { el, unmount } = await mountRichTable()
    const iconTypeOf = (colId: string) =>
      el.querySelector(`th[data-col-id="${colId}"] .page-db__th-icon`)?.getAttribute('data-type')
    expect(iconTypeOf('calc')).toBe('formula')
    expect(iconTypeOf('rel')).toBe('relation')
    expect(iconTypeOf('roll')).toBe('rollup')
    unmount()
  })

  it('opens a row directly from the hover OPEN pill inside the title cell', async () => {
    const { el, unmount } = await mountRichTable()
    const openBtn = el.querySelector<HTMLButtonElement>('.page-db__title-open')
    expect(openBtn).not.toBeNull()
    expect(openBtn?.textContent?.trim()).toBe('OPEN')
    act(() => openBtn?.click())
    await settle()
    expect(document.querySelector('.page-db__peek')).not.toBeNull()
    unmount()
  })

  it('auto-fits a column width on resize handle double-click', async () => {
    const { el, store, viewId, unmount } = await mountRichTable()
    await act(async () => {
      const db = await store.getDatabase('main')
      const view = db?.schema.views.find((v) => v.id === viewId)
      if (!view) return
      const res = await createDatabaseEngine({ store }).edit('main', {
        steps: [
          {
            op: 'updateView',
            id: viewId,
            changes: { columns: [{ property: 'notes', visible: true, width: 100 }] },
          },
        ],
      })
      expect(res.ok).toBe(true)
    })
    await settle()
    const handle = el.querySelector<HTMLElement>('th[data-col-id="notes"] .page-db__resize')
    expect(handle).not.toBeNull()
    act(() => {
      handle?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    await settle()
    const updatedView = (await store.getDatabase('main'))?.schema.views.find((v) => v.id === viewId)
    const notesCol = updatedView?.columns.find((c) => c.property === 'notes')
    expect(notesCol?.width).toBeGreaterThan(200)
    unmount()
  })

  it('renders an auto-resizing textarea when per-column wrap or wrapCells is active and respects row density', async () => {
    const { el, engine, viewId, unmount } = await mountRichTable()
    expect(el.querySelector('td[data-col-id="notes"] textarea')).toBeNull()
    await act(async () => {
      await engine.edit('main', {
        steps: [
          {
            op: 'updateView',
            id: viewId,
            changes: {
              rowDensity: 'compact',
              columns: [
                { property: 'title', visible: true, width: 220 },
                { property: 'notes', visible: true, width: 200, wrap: true },
              ],
            },
          },
        ],
      })
    })
    await settle()
    expect(el.querySelector('.page-db__table')?.getAttribute('data-density')).toBe('compact')
    const area = el.querySelector<HTMLTextAreaElement>('td[data-col-id="notes"] textarea.page-db__input--wrap')
    expect(area).not.toBeNull()
    expect(el.querySelector('td[data-col-id="title"] textarea')).toBeNull()
    unmount()
  })

  it('spans shown.length + 3 columns, freezes tfoot cells, and renders formatted group calculation badges', async () => {
    const { el, engine, viewId, unmount } = await mountRichTable()
    await act(async () => {
      await engine.edit('main', {
        steps: [
          {
            op: 'updateView',
            id: viewId,
            changes: {
              frozenColumns: 1,
              group: { property: 'stage', hideEmpty: true, order: [], hidden: [] },
              calculations: { budget: 'sum' },
            },
          },
        ],
      })
    })
    await settle()
    const shownCount = el.querySelectorAll('thead th.page-db__th').length
    const groupTh = el.querySelector<HTMLTableCellElement>('.page-db__group-head th')
    const newRowTd = el.querySelector<HTMLTableCellElement>('.page-db__newrow td')
    expect(groupTh?.colSpan).toBe(shownCount + 3)
    expect(newRowTd?.colSpan).toBe(shownCount + 3)
    expect(el.querySelector('.page-db__calc-value')?.textContent).toBe('$4,000')
    expect(el.querySelector('.page-db__group-calc-val')?.textContent).toBe('$4,000')
    expect(el.querySelectorAll('tfoot td.is-frozen').length).toBe(1)
    unmount()
  })
})
