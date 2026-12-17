// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

async function setup() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Tasks' })
  await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'pts', name: 'Points', type: 'number' },
      { op: 'addRow', id: 'a', values: { title: 'Alpha', pts: 3 } },
      { op: 'addRow', id: 'b', values: { title: 'Beta', pts: 9 } },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} />))
  await settle()
  return { el, store, unmount: () => act(() => root.unmount()) }
}
afterEach(() => {
  document.body.innerHTML = ''
})
const q = (el: HTMLElement, sel: string) => document.querySelector<HTMLElement>(sel)
const byText = (el: HTMLElement, text: string) =>
  [...document.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent.trim() === text)

describe('database UX', () => {
  it('the add-view menu explains each view and Escape closes it', async () => {
    const { el, unmount } = await setup()
    act(() => q(el, '[aria-label="Add a view"]')?.click())
    const card = q(el, '[aria-label="New view"]')
    expect(card?.textContent).toContain('Cards in columns')
    expect(card?.querySelectorAll('[role="menuitem"]').length).toBe(10)
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(q(el, '[aria-label="New view"]')).toBeNull()
    unmount()
  })

  it('shows a filter that is only yours as a chip marked yours, and its clear drops it without touching the view', async () => {
    const { el, store, unmount } = await setup()
    act(() => byText(el, 'Filter')?.click())
    act(() => byText(el, '+ Add filter')?.click())
    await settle()
    // Closing the panel leaves a filter that was never saved.
    act(() => byText(el, 'Filter')?.click())
    await settle()
    const chip = q(el, '.page-db__view-chip.is-mine')
    expect(chip).not.toBeNull()
    expect(chip?.textContent).toContain('yours')
    // The reader can see what it is and clear it, which puts the view back rather than editing it.
    act(() => chip?.querySelector('button')?.click())
    await settle()
    expect(q(el, '.page-db__view-chip')).toBeNull()
    const stored = await store.getDatabase('d1')
    expect(stored?.schema.views[0]?.filter ?? null).toBeNull()
    unmount()
  })

  it('names the first condition of a multi-condition filter instead of counting it', async () => {
    const { el, unmount } = await setup()
    act(() => byText(el, 'Filter')?.click())
    act(() => byText(el, '+ Add filter')?.click())
    act(() => byText(el, '+ Add filter')?.click())
    await settle()
    act(() => byText(el, 'Filter')?.click())
    await settle()
    const chip = q(el, '.page-db__view-chip')
    expect(chip?.textContent).toContain('Name')
    expect(chip?.textContent).toContain('+ 1 more')
    expect(chip?.textContent).not.toContain('2 filters')
    unmount()
  })

  it('shows a sort that is only yours the same way', async () => {
    const { el, unmount } = await setup()
    act(() => byText(el, 'Sort')?.click())
    act(() => byText(el, '+ Add sort')?.click())
    await settle()
    act(() => byText(el, 'Sort')?.click())
    await settle()
    const chip = q(el, '.page-db__view-chip.is-mine')
    expect(chip).not.toBeNull()
    expect(chip?.textContent).toMatch(/ascending|descending/)
    act(() => chip?.querySelector('button')?.click())
    await settle()
    expect(q(el, '.page-db__view-chip')).toBeNull()
    unmount()
  })

  it('the filter panel builds nested And/Or groups and saves them to the view', async () => {
    const { el, store, unmount } = await setup()
    act(() => byText(el, 'Filter')?.click())
    const root = q(el, '[aria-label="Match filters"]')
    expect(root?.textContent).toContain('All')
    expect(document.body.textContent).toContain('Rows must match every filter')
    act(() => byText(el, '+ Add filter group')?.click())
    expect(q(el, '[aria-label="Match group"]')).not.toBeNull()
    // Two conditions, the nested one inside a group: the badge counts both.
    act(() => byText(el, '+ Add filter')?.click())
    const filterTab = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Filter'))
    expect(filterTab?.textContent).toContain('2')
    // Switch the top level to Any, then save the tree onto the view.
    act(() => q(el, '[aria-label="Match filters"]')?.click())
    const any = document.body.querySelector<HTMLElement>('[role="option"][data-value="or"]')
    expect(any).not.toBeNull()
    act(() => any?.click())
    expect(document.body.textContent).toContain('Rows can match any filter')
    act(() => byText(el, 'Save for everyone')?.click())
    await settle()
    const stored = await store.getDatabase('d1')
    expect(stored?.schema.views[0]?.filter).toMatchObject({ or: expect.any(Array) })
    // The nested group kept both conditions; the top level joins with Any.
    const saved = stored?.schema.views[0]?.filter as { or: { and: unknown[] }[] }
    expect(saved.or).toHaveLength(1)
    expect(saved.or[0]?.and).toHaveLength(2)
    expect(saved.or[0]?.and[0]).toMatchObject({ property: expect.any(String), op: 'equals' })
    unmount()
  })

  it('dragging a row sets the manual order', async () => {
    const { el, store, unmount } = await setup()
    const order = async () => {
      const db = await store.getDatabase('d1')
      const rows = await store.listRows('d1')
      const ranked = [...rows].sort((a, b) => (a.rank ?? a.seq) - (b.rank ?? b.seq))
      return { ids: ranked.map((r) => r.id).join(','), revision: db?.revision }
    }
    expect((await order()).ids).toBe('a,b')
    const grips = [...document.querySelectorAll<HTMLElement>('[aria-label="Drag to reorder row"]')]
    expect(grips.length).toBe(2)
    const rows = [...document.querySelectorAll<HTMLElement>('.page-db__row')]
    const carried: Record<string, string> = {}
    const drag = (target: HTMLElement, type: string) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', {
        value: {
          getData: (key: string) => carried[key] ?? '',
          setData: (key: string, value: string) => {
            carried[key] = value
          },
          effectAllowed: 'move',
          dropEffect: 'move',
        },
      })
      act(() => {
        target.dispatchEvent(event)
      })
    }
    const grip = grips[1]
    const target = rows[0]
    if (!grip || !target) throw new Error('no rows to drag')
    drag(grip, 'dragstart')
    drag(target, 'dragover')
    drag(target, 'drop')
    await settle()
    expect((await order()).ids).toBe('b,a')
    unmount()
  })

  it('clicking outside closes a floating panel', async () => {
    const { el, unmount } = await setup()
    act(() => byText(el, 'Filter')?.click())
    expect(q(el, '[aria-label="Filter settings"]')).not.toBeNull()
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(q(el, '[aria-label="Filter settings"]')).toBeNull()
    unmount()
  })

  it('the New page row at the bottom of a table adds a row', async () => {
    const { el, store, unmount } = await setup()
    act(() => byText(el, 'New page')?.click())
    await settle()
    expect((await store.listRows('d1')).length).toBe(3)
    unmount()
  })

  it('the plus at the end of the header adds a typed property named after its type', async () => {
    const { el, store, unmount } = await setup()
    act(() => q(el, '[aria-label="Add a property"]')?.click())
    act(() => byText(el, 'Checkbox')?.click())
    await settle()
    const names = (await store.getDatabase('d1'))?.schema.properties.map((p) => p.name)
    expect(names).toContain('Checkbox')
    unmount()
  })

  it('a column header menu sorts the view and inserts a column to the left', async () => {
    const { el, store, unmount } = await setup()
    act(() => q(el, '[aria-label="Points column options"]')?.click())
    act(() => byText(el, 'Sort descending')?.click())
    await settle()
    const view = (await store.getDatabase('d1'))?.schema.views[0]
    expect(view?.sorts).toEqual([{ property: 'pts', direction: 'desc' }])
    act(() => q(el, '[aria-label="Points column options"]')?.click())
    act(() => byText(el, 'Insert left')?.click())
    await settle()
    const props = (await store.getDatabase('d1'))?.schema.properties.map((p) => p.name)
    expect(props).toEqual(['Name', 'Property', 'Points'])
    unmount()
  })

  it('typing a new tag name creates a colored option and sets it on the row', async () => {
    const { el, store, unmount } = await setup()
    await createDatabaseEngine({ store }).edit('d1', {
      steps: [{ op: 'addProperty', id: 'tg', name: 'Tags', type: 'multi_select' }],
    })
    await settle()
    act(() => q(el, '[aria-label="Add to Tags"]')?.click())
    const input = q(document.body, 'input[aria-label="Add Tags tag"]') as HTMLInputElement
    expect(input).not.toBeNull()
    const press = (node: HTMLInputElement, value: string) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      set?.call(node, value)
      act(() => {
        node.dispatchEvent(new Event('input', { bubbles: true }))
      })
      act(() => {
        node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
    }
    press(input, 'Urgent')
    await settle()
    const db = await store.getDatabase('d1')
    const prop = db?.schema.properties.find((p) => p.id === 'tg')
    const options = prop?.type === 'multi_select' ? prop.config.options : []
    expect(options.map((o) => o.name)).toEqual(['Urgent'])
    expect(options[0]?.color).toBe('blue')
    const rows = await store.listRows('d1')
    const tagged = rows.filter((r) => (r.values['tg'] as string[] | undefined)?.includes(options[0]?.id ?? 'x'))
    expect(tagged.length).toBe(1)
    unmount()
  })

  it('hovering a chart mark shows a tooltip bubble', async () => {
    const { el, store, unmount } = await setup()
    await createDatabaseEngine({ store }).edit('d1', {
      steps: [{ op: 'addView', id: 'ch', layout: 'chart', name: 'Chart' }],
    })
    await settle()
    const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"], a, button')].find((b) =>
      b.textContent.trim().startsWith('Chart'),
    )
    act(() => tab?.click())
    await settle()
    const mark = q(
      el,
      '.page-db__chart-svg rect.page-db__bar, .page-db__chart-svg circle, .page-db__chart-svg path.page-db__slice',
    )
    expect(mark).not.toBeNull()
    act(() => {
      mark?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 10 }))
    })
    expect(q(el, '.page-db__chart-tip')?.textContent).toMatch(/:\s*\d/)
    unmount()
  })

  it('clicking the empty timeline row adds an item on that day', async () => {
    const { el, store, unmount } = await setup()
    await createDatabaseEngine({ store }).edit('d1', {
      steps: [
        { op: 'addProperty', id: 'dt', name: 'When', type: 'date' },
        { op: 'addView', id: 'tl', layout: 'timeline', name: 'Plan' },
      ],
    })
    await settle()
    const tab = [...document.querySelectorAll<HTMLElement>('button, a, [role="tab"]')].find((b) =>
      b.textContent.trim().startsWith('Plan'),
    )
    act(() => tab?.click())
    await settle()
    act(() => q(el, '[aria-label="Add an item on a day"]')?.click())
    await settle()
    const rows = await store.listRows('d1')
    expect(rows.length).toBe(3)
    expect(rows.some((r) => typeof (r.values['dt'] as { start?: string } | undefined)?.start === 'string')).toBe(true)
    unmount()
  })

  it('typing a new status name creates it in the first group and sets it', async () => {
    const { el, store, unmount } = await setup()
    await createDatabaseEngine({ store }).edit('d1', {
      steps: [{ op: 'addProperty', id: 'st', name: 'Stage', type: 'status' }],
    })
    await settle()
    act(() => q(el, 'button[aria-label="Stage"]')?.click())
    const input = q(document.body, 'input[aria-label="Add Stage tag"]') as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(input, 'Blocked')
    act(() => {
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await settle()
    const prop = (await store.getDatabase('d1'))?.schema.properties.find((p) => p.id === 'st')
    const cfg = prop?.type === 'status' ? prop.config : undefined
    const id = cfg?.options.find((o) => o.name === 'Blocked')?.id
    expect(id).toBeDefined()
    expect(cfg?.groups[0]?.optionIds).toContain(id)
    const rows = await store.listRows('d1')
    expect(rows.filter((r) => r.values['st'] === id).length).toBe(1)
    unmount()
  })

  it('a select cell opens a pill picker, picks an option, shows its pill, and clears', async () => {
    const { el, store, unmount } = await setup()
    await createDatabaseEngine({ store }).edit('d1', {
      steps: [
        {
          op: 'addProperty',
          id: 'pr',
          name: 'Priority',
          type: 'select',
          config: { options: [{ id: 'hi', name: 'High', color: 'red' }] },
        },
      ],
    })
    await settle()
    act(() => q(el, 'button[aria-label="Priority"]')?.click())
    expect(q(document.body, '[aria-label="Priority options"]')).not.toBeNull()
    act(() => q(document.body, '[data-option-id="hi"]')?.click())
    await settle()
    expect(q(document.body, '[aria-label="Priority options"]')).toBeNull()
    const rows = await store.listRows('d1')
    expect(rows.filter((r) => r.values['pr'] === 'hi').length).toBe(1)
    expect(q(el, 'button[aria-label="Priority"] .page-db__chip--red')?.textContent).toBe('High')
    act(() => q(el, 'button[aria-label="Priority"] .page-db__chip--red')?.click())
    act(() => byText(document.body, 'Clear')?.click())
    await settle()
    expect((await store.listRows('d1')).filter((r) => r.values['pr'] === 'hi').length).toBe(0)
    unmount()
  })
})
