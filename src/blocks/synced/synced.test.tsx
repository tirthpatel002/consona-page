// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryStore } from '../../editor/core'
import { createSyncedPlugin, syncedKey } from '.'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 40)))

function mount(pages: ReturnType<typeof createMemoryStore>, syncId: string) {
  const plugin = createSyncedPlugin({ pages })
  const block = plugin.blocks?.[0]
  if (!block) throw new Error('synced block missing')
  const validated = block.validate({ syncId })
  if (!validated.ok) throw new Error('synced props should validate')
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(<>{validated.render({ editable: true, updateProps: () => {}, selectBlock: () => {} })}</>))
  return { host, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('synced block', () => {
  it('an empty shared body says what it is instead of showing a blank box', async () => {
    const pages = createMemoryStore()
    const one = mount(pages, 'empty1')
    await settle()
    expect(one.host.querySelector('.page-synced__hint')?.textContent).toContain('every copy updates')
    expect(one.host.querySelector('.page-synced')?.getAttribute('data-empty')).toBe('true')
    await act(async () => {
      await pages.put(syncedKey('empty1'), {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'filled in' }] }],
      })
    })
    await settle()
    expect(one.host.querySelector('.page-synced__hint')).toBeNull()
    one.unmount()
  })

  it('two copies share one body: typing in one shows in the other', async () => {
    const pages = createMemoryStore()
    const a = mount(pages, 's1')
    const b = mount(pages, 's1')
    await settle()
    const editorA = a.host.querySelector('.ProseMirror')
    const editorB = b.host.querySelector('.ProseMirror')
    expect(editorA).not.toBeNull()
    expect(editorB).not.toBeNull()
    // Write through the store as the nested editor would on typing; both copies must refresh.
    await act(async () => {
      await pages.put(syncedKey('s1'), {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'shared words' }] }],
      })
    })
    await settle()
    expect(b.host.textContent).toContain('shared words')
    expect(a.host.textContent).toContain('shared words')
    a.unmount()
    b.unmount()
  })

  it('starts empty for a fresh sync id and each insert gets its own id', async () => {
    const pages = createMemoryStore()
    const plugin = createSyncedPlugin({ pages })
    const block = plugin.blocks?.[0]
    if (!block) throw new Error('synced block missing')
    const one = block.createProps()
    const two = block.createProps()
    expect(one).not.toEqual(two)
    const solo = mount(pages, String((one as { syncId: string }).syncId))
    await settle()
    expect(solo.host.querySelector('.ProseMirror')).not.toBeNull()
    expect(solo.host.textContent).not.toContain('shared words')
    solo.unmount()
  })

  it('shows a problem state when the store read fails', async () => {
    const pages = createMemoryStore()
    const broken = {
      ...pages,
      get: () => Promise.reject(new Error('nope')),
    }
    const plugin = createSyncedPlugin({ pages: broken })
    const block = plugin.blocks?.[0]
    if (!block) throw new Error('synced block missing')
    const validated = block.validate({ syncId: 's1' })
    if (!validated.ok) throw new Error('synced props should validate')
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<>{validated.render({ editable: true, updateProps: () => {}, selectBlock: () => {} })}</>))
    await settle()
    expect(host.textContent).toContain('could not be loaded')
    act(() => root.unmount())
  })
})
