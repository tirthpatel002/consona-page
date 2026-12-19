// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'
import type { DatabaseHost } from './host'
import { createInterfaceGanttRenderer } from './interfaceGanttSlot'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 40)))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('upgraded TimelineView and renderTimeline host slot', () => {
  async function setupTimeline(hostExtra: Partial<DatabaseHost> = {}) {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd1', title: 'Roadmap' })
    await engine.edit('d1', {
      steps: [
        { op: 'addProperty', id: 'start_dt', name: 'Start', type: 'date' },
        { op: 'addProperty', id: 'end_dt', name: 'End', type: 'date' },
        {
          op: 'addProperty',
          id: 'phase',
          name: 'Phase',
          type: 'select',
          config: {
            options: [
              { id: 'p_plan', name: 'Plan', color: 'blue' },
              { id: 'p_ship', name: 'Ship', color: 'green' },
            ],
          },
        },
        {
          op: 'addProperty',
          id: 'deps',
          name: 'Blocked by',
          type: 'relation',
          config: { targetDatabaseId: 'd1', reverseId: null, limitOne: false },
        },
        { op: 'addView', id: 'tl', layout: 'timeline', name: 'Schedule' },
        {
          op: 'updateView',
          id: 'tl',
          changes: {
            group: { property: 'phase', hideEmpty: true, order: [], hidden: [] },
            options: {
              dateProperty: 'start_dt',
              zoom: 'month',
              colourBy: 'phase',
              dependencies: 'deps',
              dependencyShift: 'shift_overlap',
            },
          },
        },
        {
          op: 'addRow',
          id: 'r1',
          values: {
            title: 'Design freeze',
            phase: 'p_plan',
            start_dt: { start: '2027-01-10', end: '2027-01-14' },
            end_dt: { start: '2027-01-15' },
          },
        },
        {
          op: 'addRow',
          id: 'r2',
          values: {
            title: 'Launch milestone',
            phase: 'p_ship',
            start_dt: { start: '2027-01-15' },
            end_dt: { start: '2027-01-15' },
            deps: ['r1'],
          },
        },
      ],
    })
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    const host: DatabaseHost = { store, engine, ...hostExtra }
    act(() => root.render(<DatabaseView databaseId="d1" host={host} initialViewId="tl" />))
    await settle()
    return { el, store, engine, unmount: () => act(() => root.unmount()) }
  }

  it('renders collapsible swimlanes, milestone diamonds, dependency SVG with connection dots, and cascades shifts', async () => {
    const { el, store, unmount } = await setupTimeline()
    // Two swimlane group headers exist and can collapse.
    const groups = [...el.querySelectorAll<HTMLButtonElement>('.page-db__tl-group-head')]
    expect(groups.map((g) => g.textContent)).toEqual(['Plan1', 'Ship1'])

    // Single-day item renders a milestone diamond.
    expect(el.querySelector('.page-db__tl-milestone')).not.toBeNull()

    // Dependency SVG edge + interactive connection dots exist.
    expect(el.querySelector('.page-db__tl-dep[data-from="r1"][data-to="r2"]')).not.toBeNull()
    expect(el.querySelectorAll('.page-db__tl-conn-dot').length).toBeGreaterThanOrEqual(4)

    // Nudging r1's end forward by 2 days causes overlap with r2 (Jan 15) and cascades r2 forward.
    const r1End = el.querySelector<HTMLElement>('[aria-label="Design freeze end"]')
    expect(r1End).not.toBeNull()
    act(() => {
      r1End?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    await settle()
    const r2Row = (await store.listRows('d1')).find((r) => r.id === 'r2')
    expect((r2Row?.values['start_dt'] as { start?: string } | undefined)?.start).toBe('2027-01-16')

    // Collapsing first swimlane hides its row.
    act(() => groups[0]?.click())
    await settle()
    expect(el.querySelectorAll('.page-db__tl-bar').length).toBe(1)
    unmount()
  })

  it('supports separate endDateProperty and sticky create strip range creation', async () => {
    const { el, engine, store, unmount } = await setupTimeline()
    await act(async () => {
      await engine.edit('d1', {
        steps: [
          {
            op: 'updateView',
            id: 'tl',
            changes: {
              group: null,
              options: { dateProperty: 'start_dt', endDateProperty: 'end_dt', zoom: 'month' },
            },
          },
        ],
      })
    })
    await settle()
    const r1Bar = el.querySelector<HTMLElement>('.page-db__tl-row[data-row="r1"] .page-db__tl-bar')
    expect(r1Bar?.getAttribute('title')).toBe('2027-01-10 to 2027-01-15')

    const strip = el.querySelector<HTMLElement>('.page-db__tl-create-strip')
    expect(strip).not.toBeNull()
    act(() => strip?.click())
    await settle()
    expect((await store.listRows('d1')).length).toBe(3)
    unmount()
  })

  it('delegates to host.renderTimeline and wires createInterfaceGanttRenderer cleanly', async () => {
    const received: Record<string, unknown>[] = []
    const FakeGantt = (p: Record<string, unknown>) => {
      received.push(p)
      const items = p['items'] as readonly unknown[]
      return (
        <div data-testid="host-gantt">
          <span data-count={items.length} />
          <button
            type="button"
            onClick={() =>
              (p['onDependencyChange'] as (e: { fromId: string; toId: string; action: 'add' | 'remove' }) => void)({
                fromId: 'r1',
                toId: 'r2',
                action: 'remove',
              })
            }
          >
            Unlink
          </button>
          <button type="button" onClick={() => (p['onSelectItem'] as (id: string) => void)('r1')}>
            Inspect
          </button>
        </div>
      )
    }
    const spy = vi.fn(createInterfaceGanttRenderer(FakeGantt, { rowHeight: 44 }))
    const { el, store, unmount } = await setupTimeline({ renderTimeline: spy })
    expect(spy).toHaveBeenCalled()
    expect(el.querySelector('[data-testid="host-gantt"]')).not.toBeNull()
    expect(received[0]?.['rowHeight']).toBe(44)
    expect(received[0]?.['showDependencies']).toBe(true)

    // Unlink triggers onUpdateRow back into the database relation property.
    const unlinkBtn = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Unlink')
    act(() => unlinkBtn?.click())
    await settle()
    const r2 = (await store.listRows('d1')).find((r) => r.id === 'r2')
    expect(r2?.values['deps']).toBeUndefined()

    // Selecting an item invokes onOpen (opening side peek).
    const inspectBtn = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Inspect')
    act(() => inspectBtn?.click())
    await settle()
    expect(document.querySelector('.page-db__peek')).not.toBeNull()
    unmount()
  })
})
