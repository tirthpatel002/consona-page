// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'
import type { DatabaseHost } from './host'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

async function setup() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  const copyPageContent = vi.fn()
  const host: DatabaseHost = { store, engine, copyPageContent }
  await engine.createDatabase({ id: 'd1', title: 'Tasks' })
  await engine.edit('d1', {
    steps: [
      { op: 'addProperty', id: 'pts', name: 'Points', type: 'number' },
      { op: 'addRow', id: 'a', values: { title: 'Alpha', pts: 3 } },
    ],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={host} />))
  await settle()
  return { el, host, copyPageContent, unmount: () => act(() => root.unmount()) }
}

const button = (el: HTMLElement, text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
// Toolbar tabs may carry a badge count, so match them by prefix.
const tabButton = (el: HTMLElement, text: string) =>
  [...document.querySelectorAll('button')].find((b) => (b.title || b.textContent.trim()).startsWith(text))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('Database templates', () => {
  it('creates a template in the panel, renames it and sets a repeat interval', async () => {
    const { el, host, unmount } = await setup()
    act(() => tabButton(el, 'Templates')?.click())
    await settle()
    act(() => button(el, 'New template')?.click())
    await settle()
    let templates = (await host.store.getDatabase('d1'))?.schema.templates ?? []
    expect(templates.length).toBe(1)
    expect(templates[0].name).toBe('Untitled template')

    const name = document.querySelector<HTMLInputElement>('.page-db__template-name')
    expect(name).not.toBeNull()
    if (name) {
      act(() => {
        name.value = 'Bug report'
        name.dispatchEvent(new Event('input', { bubbles: true }))
        name.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      })
      await settle()
    }
    const repeat = document.querySelector<HTMLElement>('button[aria-label^="Repeat"]')
    expect(repeat).not.toBeNull()
    if (repeat) {
      act(() => repeat.click())
      await settle()
      const option = document.body.querySelector<HTMLElement>('[role="option"][data-value="week"]')
      expect(option).not.toBeNull()
      act(() => option?.click())
      await settle()
    }
    templates = (await host.store.getDatabase('d1'))?.schema.templates ?? []
    expect(templates[0]?.name).toBe('Bug report')
    expect(templates[0]?.repeat).toBe('week')
    unmount()
  })

  it('New dropdown makes a row from the template, copies its page body and stamps lastRunAt', async () => {
    const { el, host, copyPageContent, unmount } = await setup()
    await host.engine.edit('d1', {
      steps: [{ op: 'addTemplate', id: 'tpl1', name: 'Bug', values: { title: 'Untitled bug', pts: 5 } }],
    })
    await settle()
    const summary = document.querySelector<HTMLElement>('[aria-label="New from a template"]')
    expect(summary).not.toBeNull()
    act(() => summary?.click())
    await settle()
    act(() => button(el, 'Bug')?.click())
    await settle()
    const rows = await host.store.listRows('d1')
    expect(rows.length).toBe(2)
    const made = rows.find((r) => r.id !== 'a')
    expect(made?.values).toMatchObject({ title: 'Untitled bug', pts: 5 })
    expect(copyPageContent).toHaveBeenCalledWith('tpl1', made?.id)
    const templates = (await host.store.getDatabase('d1'))?.schema.templates ?? []
    expect(typeof templates[0]?.lastRunAt).toBe('number')
    unmount()
  })

  it('edits template values through the peek', async () => {
    const { el, host, unmount } = await setup()
    await host.engine.edit('d1', {
      steps: [{ op: 'addTemplate', id: 'tpl1', name: 'Bug', values: { title: 'Untitled bug' } }],
    })
    await settle()
    act(() => tabButton(el, 'Templates')?.click())
    await settle()
    act(() => button(el, 'Edit values')?.click())
    await settle()
    const peek = document.querySelector('.page-db__peek')
    expect(peek).not.toBeNull()
    // Commit a number into the Points cell.
    const cell = [...document.querySelectorAll<HTMLElement>('.page-db__peek-prop')].find((p) =>
      p.textContent.includes('Points'),
    )
    const input = cell?.querySelector('input')
    expect(input).not.toBeNull()
    if (input) {
      act(() => {
        input.value = '8'
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      })
      await settle()
    }
    const templates = (await host.store.getDatabase('d1'))?.schema.templates ?? []
    expect(templates[0]?.values['pts']).toBe(8)
    unmount()
  })
})
