// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'
import { Select } from './select'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

afterEach(() => {
  document.body.innerHTML = ''
})

const OPTIONS = [{ id: 'o1', name: 'Discovery', color: 'gray' as const }]

const PROPS = [
  { id: 'pick', name: 'Stage', type: 'select', config: { options: OPTIONS } },
  { id: 'tags', name: 'Tags', type: 'multi_select', config: { options: OPTIONS } },
  { id: 'when', name: 'Target', type: 'date', config: { includeTime: false } },
  {
    id: 'who',
    name: 'People',
    type: 'person',
    config: {
      people: [
        { id: 'p1', name: 'Tom Okafor' },
        { id: 'p2', name: 'Priya Raman' },
      ],
    },
  },
] as const

/**
 * Every menu renders at the document level, not inside the cell or the block that opened it. That is the
 * whole point: a table cell clips its overflow and the view scrolls, so a menu drawn inside either one is
 * cut off. Each case opens a menu and asserts the panel is a child of the document body, that nothing in
 * the grid contains it, and that it was placed (a rect and a visible box), never left at 0,0 hidden.
 */
describe('menus render at the document level', () => {
  const open = async (selector: string, openFooter = false) => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    await engine.createDatabase({ id: 'd1', title: 'Plan' })
    await engine.edit('d1', {
      steps: [
        ...PROPS.map((property) => ({
          op: 'addProperty' as const,
          id: property.id,
          name: property.name,
          type: property.type,
          config: property.config,
        })),
        {
          op: 'addRow',
          id: 'r1',
          values: { title: 'Warehouse cutover', pick: 'o1', tags: ['o1'], when: '2027-01-18', who: ['p1'] },
        },
      ],
    })
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} />))
    await settle()
    await settle()
    if (openFooter) {
      const reveal = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Calculate')
      act(() => reveal?.click())
      await settle()
    }
    const trigger = document.querySelector<HTMLElement>(selector)
    expect(trigger, `no trigger for ${selector}`).not.toBeNull()
    act(() => trigger?.click())
    await settle()
    const panel = document.querySelector<HTMLElement>('.page-popover')
    return { panel, unmount: () => act(() => root.unmount()) }
  }

  const expectAtDocumentLevel = (panel: HTMLElement | null) => {
    expect(panel).not.toBeNull()
    // A child of the body is outside every cell, scroll box, transform and stacking context in the page.
    expect(panel?.parentElement).toBe(document.body)
    expect(panel?.closest('.page-db__scroll')).toBeNull()
    expect(panel?.closest('td')).toBeNull()
    // Placed, not parked: the placement hook writes a position and unhides the panel once it has measured.
    expect(panel?.getAttribute('style')).toContain('left:')
    expect(panel?.style.visibility).toBe('visible')
  }

  it('a select inside a clipping box lands in the document, not in the box', async () => {
    const el = document.createElement('div')
    // The shape of a table cell: a fixed box with overflow hidden, inside a scrolling frame.
    el.innerHTML =
      '<div class="page-db__scroll" style="overflow:auto;height:40px"><div style="overflow:hidden;width:80px;height:24px"></div></div>'
    document.body.appendChild(el)
    const box = el.querySelector<HTMLElement>('div > div') as HTMLElement
    const root = createRoot(box)
    act(() =>
      root.render(
        <Select value="" onChange={() => undefined} aria-label="Pick a stage">
          <option value="">Choose…</option>
          <option value="o1">Discovery</option>
        </Select>,
      ),
    )
    await settle()
    act(() => document.querySelector<HTMLElement>('.page-db__sel')?.click())
    await settle()
    const panel = document.querySelector<HTMLElement>('.page-popover')
    expectAtDocumentLevel(panel)
    act(() => root.unmount())
  })

  it('a select menu opened inside the grid', async () => {
    // The calculation row is inside the clipped, scrolling grid, so its Select is the case that matters here:
    // a menu drawn where it opens would be cut off by the table's overflow.
    const { panel, unmount } = await open('.page-db__td .page-db__sel', true)
    expectAtDocumentLevel(panel)
    unmount()
  })

  it('the view options menu opened from the tab strip', async () => {
    const { panel, unmount } = await open('.page-db__tab-more')
    expectAtDocumentLevel(panel)
    unmount()
  })

  it('the property menu opened from the column header', async () => {
    const { panel, unmount } = await open('.page-db__add-col')
    expectAtDocumentLevel(panel)
    unmount()
  })
})
