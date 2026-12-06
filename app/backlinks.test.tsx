// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryRegistryStorage, createMemoryStore, createPageRegistry, type JsonObject } from '../src/editor/core'
import { BacklinksSection, findBacklinks } from './Backlinks'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

const docWithRef = (pageId: string): JsonObject => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'see' }] },
    { type: 'embedBlock', attrs: { blockType: 'pageReference', props: { pageId } } },
  ],
})

const plainDoc: JsonObject = { type: 'doc', content: [{ type: 'paragraph' }] }

async function setup() {
  const pages = createMemoryStore()
  const registry = createPageRegistry({ storage: createMemoryRegistryStorage(), pages })
  const target = await registry.create({ title: 'Target' })
  await pages.put(target.id, plainDoc)
  const alpha = await registry.create({ title: 'Alpha' })
  await pages.put(alpha.id, docWithRef(target.id))
  const beta = await registry.create({ title: 'Beta' })
  await pages.put(beta.id, plainDoc)
  return { pages, registry, target, alpha, beta }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('findBacklinks', () => {
  it('lists pages whose body links to the target and skips plain pages and the target itself', async () => {
    const { pages, registry, target, alpha } = await setup()
    const links = await findBacklinks(pages, registry, target.id)
    expect(links).toEqual([{ pageId: alpha.id, title: 'Alpha' }])
  })

  it('leaves out trashed pages', async () => {
    const { pages, registry, target, alpha } = await setup()
    await registry.moveToTrash(alpha.id)
    expect(await findBacklinks(pages, registry, target.id)).toEqual([])
  })
})

describe('BacklinksSection', () => {
  it('updates the list when a link is added on another page', async () => {
    const { pages, registry, target, alpha, beta } = await setup()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    const opened: string[] = []
    act(() =>
      root.render(
        <BacklinksSection
          registry={registry}
          pages={pages}
          targetId={target.id}
          version={0}
          onOpen={(id) => opened.push(id)}
        />,
      ),
    )
    await settle()
    expect(el.textContent).toContain('Backlinks')
    expect(el.textContent).toContain('Alpha')
    expect(el.textContent).not.toContain('Beta')
    // A link added later shows up on its own, through the store subscription.
    await act(async () => {
      await pages.put(beta.id, docWithRef(target.id))
    })
    await settle()
    expect(el.textContent).toContain('Beta')
    // And removing the only link takes the page off the list.
    await act(async () => {
      await pages.put(alpha.id, plainDoc)
    })
    await settle()
    expect(el.textContent).not.toContain('Alpha')
    act(() => el.querySelector<HTMLButtonElement>('.app-backlinks__link')?.click())
    expect(opened).toEqual([beta.id])
    act(() => root.unmount())
  })

  it('renders nothing when no page links to the target', async () => {
    const { pages, registry, target, alpha } = await setup()
    await pages.put(alpha.id, plainDoc)
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() =>
      root.render(
        <BacklinksSection registry={registry} pages={pages} targetId={target.id} version={0} onOpen={() => {}} />,
      ),
    )
    await settle()
    expect(el.querySelector('.app-backlinks')).toBeNull()
    act(() => root.unmount())
  })
})
