// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createMemoryRegistryStorage,
  createMemoryStore,
  createPageRegistry,
  type PageListRegistry,
} from '../../editor/core'
import { PageBlock, type PageBlockHost } from './PageBlock'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)))

function setup() {
  const pages = createMemoryStore()
  const registry: PageListRegistry = createPageRegistry({ storage: createMemoryRegistryStorage(), pages })
  const opened: string[] = []
  const made: (string | null)[] = []
  let next = 0
  const host: PageBlockHost = {
    registry,
    createPage: async (parentId) => {
      made.push(parentId)
      const record = await registry.create({ parentId, title: '' })
      return record.id
    },
    rename: async (id, title) => {
      await registry.rename(id, title)
      return true
    },
    pageId: () => 'parent',
    onOpen: (id) => opened.push(id),
  }
  return { registry, host, opened, made, takeNext: () => (next += 1) }
}

function show(host: PageBlockHost, pageId: string, onPageId: (id: string) => void = () => {}) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<PageBlock host={host} pageId={pageId} editable onPageId={onPageId} />))
  return { el, unmount: () => act(() => root.unmount()) }
}

describe('a page block', () => {
  it('makes one child page when it is inserted, under the page it sits in', async () => {
    const { host, made, registry } = setup()
    await registry.create({ id: 'parent', title: 'Quarter plan' })
    let assigned = ''
    const { unmount } = show(host, '', (id) => {
      assigned = id
    })
    await settle()
    expect(made).toEqual(['parent'])
    expect(assigned).not.toBe('')
    const children = await registry.children('parent')
    expect(children.map((c) => c.id)).toEqual([assigned])
    unmount()
    // The editor writes the new id back into the block, and the block then reads that page's title.
    const second = show(host, assigned)
    await settle()
    const title = second.el.querySelector<HTMLInputElement>('[aria-label="Page title"]')
    expect(title?.value).toBe('')
    expect(title?.placeholder).toBe('Untitled')
    second.unmount()
  })

  it('renames the page when the title is typed, and opens it from the row', async () => {
    const { host, registry, opened } = setup()
    await registry.create({ id: 'parent', title: 'Quarter plan' })
    const child = await registry.create({ parentId: 'parent', title: 'Old title' })
    const { el, unmount } = show(host, child.id)
    await settle()
    const input = el.querySelector<HTMLInputElement>('[aria-label="Page title"]')
    expect(input?.value).toBe('Old title')
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, 'Launch checklist')
      input?.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      input?.focus()
      input?.blur()
    })
    await settle()
    expect((await registry.get(child.id))?.title).toBe('Launch checklist')
    act(() => {
      el.querySelector<HTMLButtonElement>('.page-subpage__open')?.click()
    })
    expect(opened).toEqual([child.id])
    unmount()
  })

  it('does not make a second page when the block re-renders', async () => {
    const { host, made, registry } = setup()
    await registry.create({ id: 'parent', title: 'Quarter plan' })
    const { unmount } = show(host, '')
    await settle()
    act(() => {
      document.querySelector('.page-subpage__title')?.dispatchEvent(new Event('focusin', { bubbles: true }))
    })
    await settle()
    expect(made.length).toBe(1)
    unmount()
  })
})
