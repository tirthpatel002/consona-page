// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRegistryStorage, createMemoryStore, createPageRegistry } from '../../editor/core'
import { Breadcrumb } from './Breadcrumb'
import { notifyBreadcrumbChanged, setBreadcrumbHost } from './host'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLDivElement | null = null

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
    root = null
  }
  container?.remove()
  container = null
  setBreadcrumbHost(null)
  document.body.innerHTML = ''
})

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('workspace-aware Breadcrumb', () => {
  it('resolves live ancestor path from PageRegistry and navigates when ancestor is clicked', async () => {
    const registry = createPageRegistry({
      storage: createMemoryRegistryStorage(),
      pages: createMemoryStore(),
    })
    const rootPage = await registry.create({ title: 'Engineering' })
    const parentPage = await registry.create({ parentId: rootPage.id, title: 'Specs' })
    const childPage = await registry.create({ parentId: parentPage.id, title: 'Mentions RFC' })
    const onNavigate = vi.fn()

    setBreadcrumbHost({
      registry,
      getCurrentPageId: () => childPage.id,
      onNavigate,
    })

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root?.render(<Breadcrumb items={[{ label: 'Fallback' }]} onEdit={() => true} />))
    await flush()

    const nav = container.querySelector('nav[aria-label="Breadcrumb"]')
    expect(nav?.classList.contains('page-breadcrumb--workspace')).toBe(true)
    expect(nav?.textContent).toContain('Engineering')
    expect(nav?.textContent).toContain('Specs')
    expect(nav?.textContent).toContain('Mentions RFC')
    expect(nav?.textContent).not.toContain('Fallback')

    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button.page-breadcrumb__nav')]
    expect(buttons.map((b) => b.textContent)).toEqual(['Engineering', 'Specs'])
    expect(container.querySelector('[aria-current="page"]')?.textContent).toBe('Mentions RFC')

    act(() => {
      buttons[1]?.click()
    })
    expect(onNavigate).toHaveBeenCalledWith(parentPage.id)

    // Live update after rename
    await registry.rename(parentPage.id, 'Architecture Specs')
    act(() => notifyBreadcrumbChanged())
    await flush()
    expect(nav?.textContent).toContain('Architecture Specs')
  })

  it('falls back cleanly to manual editable segments when no workspace host is attached', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => root?.render(<Breadcrumb items={[{ label: 'Docs' }, { label: 'Manual Page' }]} onEdit={() => true} />))
    await flush()

    const nav = container.querySelector('nav[aria-label="Breadcrumb"]')
    expect(nav?.classList.contains('page-breadcrumb--workspace')).toBe(false)
    expect(nav?.getAttribute('role')).toBe('button')
    expect(nav?.textContent).toContain('Docs')
    expect(nav?.textContent).toContain('Manual Page')
  })
})
