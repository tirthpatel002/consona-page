// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabaseEngine } from '../engine'
import { createMemoryDatabaseStore } from '../memoryStore'
import { DatabaseView } from './DatabaseView'
import type { DatabaseHost } from './host'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

async function setup() {
  const store = createMemoryDatabaseStore()
  const engine = createDatabaseEngine({ store })
  const host: DatabaseHost = { store, engine }
  await engine.createDatabase({ id: 'd1', title: 'Tasks' })
  await engine.edit('d1', {
    steps: [{ op: 'addProperty', id: 'pts', name: 'Points', type: 'number' }],
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<DatabaseView databaseId="d1" host={host} />))
  await settle()
  return { el, host, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

const setInput = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('FormView', () => {
  it('renders an answerable question as a label above its own control', async () => {
    const { el, unmount } = await setup()
    act(() => document.querySelector<HTMLElement>('[aria-label="Add a view"]')?.click())
    act(() => document.querySelector<HTMLElement>('[aria-label="Add form view"]')?.click())
    await settle()
    // The question people fill in carries its own class, which is what gives the control its chrome;
    // the builder's question cards keep the outline instead.
    const question = document.querySelector('.page-db__form-q--answer')
    expect(question).not.toBeNull()
    expect(question?.querySelector('.page-db__form-label')?.textContent).toContain('Name')
    expect(question?.querySelector('.page-db__input')).not.toBeNull()
    unmount()
  })


  it('turns a form submission into a row', async () => {
    const { el, host, unmount } = await setup()
    act(() => document.querySelector<HTMLElement>('[aria-label="Add a view"]')?.click())
    act(() => document.querySelector<HTMLElement>('[aria-label="Add form view"]')?.click())
    await settle()
    const name = document.querySelector<HTMLInputElement>('[aria-label="Name answer"]')
    const points = document.querySelector<HTMLInputElement>('[aria-label="Points answer"]')
    expect(name).not.toBeNull()
    expect(points).not.toBeNull()
    await act(async () => {
      if (name) setInput(name, 'Gamma')
      if (points) setInput(points, '7')
    })
    await settle()
    await act(async () => {
      document.querySelector<HTMLFormElement>('form[aria-label="Form"]')?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await settle()
    expect(document.querySelector('.page-db__form-sent')).not.toBeNull()
    const rows = await host.store.listRows('d1')
    expect(rows.length).toBe(1)
    expect(rows[0]?.values['title']).toBe('Gamma')
    expect(rows[0]?.values['pts']).toBe(7)
    unmount()
  })

  it('blocks submit while a required question is unanswered', async () => {
    const { el, host, unmount } = await setup()
    act(() => document.querySelector<HTMLElement>('[aria-label="Add a view"]')?.click())
    act(() => document.querySelector<HTMLElement>('[aria-label="Add form view"]')?.click())
    await settle()
    await act(async () => {
      document.querySelector<HTMLFormElement>('form[aria-label="Form"]')?.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      )
    })
    await settle()
    expect(document.querySelector('.page-db__form-sent')).toBeNull()
    expect(document.querySelector('.page-db__input--missing')).not.toBeNull()
    expect((await host.store.listRows('d1')).length).toBe(0)
    unmount()
  })

  it('edits the form definition: removes a question and sets a submit label', async () => {
    const { el, host, unmount } = await setup()
    act(() => document.querySelector<HTMLElement>('[aria-label="Add a view"]')?.click())
    act(() => document.querySelector<HTMLElement>('[aria-label="Add form view"]')?.click())
    await settle()
    act(() => {
      ;[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Edit form')?.click()
    })
    await settle()
    expect(document.querySelector('[aria-label="Remove Points question"]')).not.toBeNull()
    act(() => document.querySelector<HTMLElement>('[aria-label="Remove Points question"]')?.click())
    await settle()
    const label = document.querySelector<HTMLInputElement>('[aria-label="Submit button label"]')
    await act(async () => {
      if (label) {
        setInput(label, 'Send it')
        label.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      }
    })
    await settle()
    const db = await host.store.getDatabase('d1')
    const formView = db?.schema.views.find((v) => v.layout === 'form')
    const def = formView?.options['form'] as { questions: { property: string }[]; submitLabel?: string }
    expect(def.questions.map((q) => q.property)).toEqual(['title'])
    expect(def.submitLabel).toBe('Send it')
    unmount()
  })
})
