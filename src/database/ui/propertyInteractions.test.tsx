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

afterEach(() => {
  document.body.innerHTML = ''
})

const OPTIONS = [
  { id: 'o1', name: 'Discovery', color: 'gray' as const },
  { id: 'o2', name: 'Build', color: 'blue' as const },
]

const PROPS = [
  { id: 'text', name: 'Notes', type: 'text', config: {} },
  { id: 'num', name: 'Budget', type: 'number', config: { format: 'number', showAs: 'number', divideBy: 1 } },
  { id: 'pick', name: 'Stage', type: 'select', config: { options: OPTIONS } },
  { id: 'tags', name: 'Tags', type: 'multi_select', config: { options: OPTIONS } },
  {
    id: 'state',
    name: 'Status',
    type: 'status',
    config: {
      options: OPTIONS,
      groups: [{ id: 'g1', name: 'All', color: 'gray', optionIds: ['o1', 'o2'] }],
    },
  },
  { id: 'when', name: 'Target', type: 'date', config: { includeTime: false } },
  { id: 'done', name: 'Approved', type: 'checkbox', config: {} },
  { id: 'site', name: 'Link', type: 'url', config: {} },
  { id: 'mail', name: 'Contact', type: 'email', config: {} },
  { id: 'tel', name: 'Phone', type: 'phone', config: {} },
  { id: 'files', name: 'Cover', type: 'files', config: {} },
  { id: 'place', name: 'Where', type: 'place', config: {} },
  { id: 'created', name: 'Created', type: 'created_time', config: {} },
  { id: 'ref', name: 'Ref', type: 'unique_id', config: { prefix: 'Q1' } },
]

async function mount() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  await engine.createDatabase({ id: 'd1', title: 'Plan' })
  // One property per edit, so a type this build refuses cannot hide the rest.
  const refused: string[] = []
  for (const p of PROPS) {
    const r = await engine.edit('d1', {
      steps: [{ op: 'addProperty', id: p.id, name: p.name, type: p.type as never, config: p.config }],
    })
    if (!r.ok) refused.push(`${p.type}: ${r.errors[0]?.code ?? 'error'}`)
  }
  if (refused.length > 0) throw new Error(`refused: ${refused.join(', ')}`)
  await engine.edit('d1', {
    steps: [{ op: 'addRow', id: 'r1', values: { title: 'Billing migration' } }],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={{ store, engine }} />))
  await settle()
  return { el, engine, unmount: () => act(() => root.unmount()) }
}

const field = (el: HTMLElement, label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)

const type = (input: HTMLInputElement | null, text: string) => {
  act(() => {
    if (!input) return
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const blur = (input: HTMLInputElement | null) => {
  // React listens for focusout; a real focus then blur is what a person leaving the cell does.
  act(() => {
    input?.focus()
    input?.blur()
  })
}

const values = async (engine: ReturnType<typeof createDatabaseEngine>) =>
  (await engine.row('d1', 'r1'))?.values ?? {}

describe('what a person can type into each kind of cell', () => {
  it('text takes a value on blur', async () => {
    const { el, engine, unmount } = await mount()
    type(field(el, 'Notes'), 'Called the vendor')
    blur(field(el, 'Notes'))
    await settle()
    expect((await values(engine)).text).toBe('Called the vendor')
    unmount()
  })

  it('number takes a figure, accepts a typed comma, and refuses words', async () => {
    const { el, engine, unmount } = await mount()
    type(field(el, 'Budget'), '1,250')
    blur(field(el, 'Budget'))
    await settle()
    expect((await values(engine)).num).toBe(1250)
    const again = field(el, 'Budget')
    type(again, 'not a number')
    blur(again)
    await settle()
    expect((await values(engine)).num).toBe(1250)
    unmount()
  })

  it('number clears when the cell is emptied', async () => {
    const { el, engine, unmount } = await mount()
    type(field(el, 'Budget'), '40')
    blur(field(el, 'Budget'))
    await settle()
    const empty = field(el, 'Budget')
    type(empty, '')
    blur(empty)
    await settle()
    expect((await values(engine)).num).toBeUndefined()
    unmount()
  })

  it('url, email and phone ask the phone for the right keyboard', async () => {
    const { el, unmount } = await mount()
    expect(field(el, 'Link')?.getAttribute('inputmode')).toBe('url')
    expect(field(el, 'Contact')?.getAttribute('inputmode')).toBe('email')
    expect(field(el, 'Phone')?.getAttribute('inputmode')).toBe('tel')
    unmount()
  })

  it('checkbox toggles on a click', async () => {
    const { el, engine, unmount } = await mount()
    const box = document.querySelector<HTMLInputElement>('input[type="checkbox"][aria-label="Approved"]')
    act(() => box?.click())
    await settle()
    expect((await values(engine)).done).toBe(true)
    unmount()
  })

  it('a select opens its options and takes one', async () => {
    const { el, engine, unmount } = await mount()
    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Stage"]')?.click())
    await settle()
    const option = document.querySelector<HTMLButtonElement>('[data-option-id="o2"]')
    act(() => option?.click())
    await settle()
    expect((await values(engine)).pick).toBe('o2')
    unmount()
  })

  it('multi-select adds a tag and takes it away again', async () => {
    const { el, engine, unmount } = await mount()
    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Add to Tags"]')?.click())
    await settle()
    act(() => document.querySelector<HTMLButtonElement>('[data-option-id="o1"]')?.click())
    await settle()
    expect((await values(engine)).tags).toEqual(['o1'])
    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Remove Discovery"]')?.click())
    await settle()
    expect((await values(engine)).tags ?? []).toEqual([])
    unmount()
  })

  it('a files cell takes a pasted link', async () => {
    const { el, engine, unmount } = await mount()
    const add = field(el, 'Add a link')
    type(add, 'https://example.com/brief.pdf')
    act(() => {
      add?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await settle()
    const files = (await values(engine)).files as readonly { name: string }[] | undefined
    expect(files?.[0]?.name).toBe('https://example.com/brief.pdf')
    unmount()
  })

  it('a date cell opens a calendar and takes the day a person clicks', async () => {
    const { el, engine, unmount } = await mount()
    const open = document.querySelector<HTMLButtonElement>('button[aria-label="Target start"]')
    expect(open).not.toBeNull()
    act(() => open?.click())
    await settle()
    const days = [...document.querySelectorAll<HTMLButtonElement>('.page-db__datepop-grid button')]
    expect(days.length).toBeGreaterThan(20)
    const day = days.find((d) => (d.getAttribute('aria-label') ?? '').endsWith('-15'))
    act(() => day?.click())
    await settle()
    const when = (await values(engine)).when as { start?: string } | undefined
    expect(when?.start?.endsWith('-15')).toBe(true)
    unmount()
  })

  it('a date cell takes a date a person types into the calendar card', async () => {
    const { el, engine, unmount } = await mount()
    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Target start"]')?.click())
    await settle()
    const typed = document.querySelector<HTMLInputElement>('input[aria-label="Type a date"]')
    expect(typed).not.toBeNull()
    type(typed, '4 mar 2027')
    act(() => {
      typed?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await settle()
    const when = (await values(engine)).when as { start?: string } | undefined
    expect(when?.start).toBe('2027-03-04')
    unmount()
  })

  it('a url cell shows a link to click, with the editor one click away', async () => {
    const { el, engine, unmount } = await mount()
    const input = field(el, 'Link')
    type(input, 'https://example.com/brief')
    blur(input)
    await settle()
    expect((await values(engine)).site).toBe('https://example.com/brief')
    const link = document.querySelector<HTMLAnchorElement>('.page-db__linkcell a')
    expect(link?.getAttribute('href')).toBe('https://example.com/brief')
    act(() => document.querySelector<HTMLButtonElement>('button[aria-label="Edit Link"]')?.click())
    await settle()
    expect(field(el, 'Link')?.value).toBe('https://example.com/brief')
    unmount()
  })

  it('a place cell takes a name', async () => {
    const { el, engine, unmount } = await mount()
    type(field(el, 'Where'), 'Berlin')
    blur(field(el, 'Where'))
    await settle()
    expect((await values(engine)).place).toEqual({ name: 'Berlin' })
    unmount()
  })

  it('the computed kinds offer no editor at all', async () => {
    const { el, unmount } = await mount()
    expect(field(el, 'Created')).toBeNull()
    expect(el.textContent).toContain('Q1-1')
    unmount()
  })
})
