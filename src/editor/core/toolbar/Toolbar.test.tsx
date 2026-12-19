// @vitest-environment jsdom
import StarterKit from '@tiptap/starter-kit'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createTestEditor } from '..'
import { Toolbar } from './Toolbar'
import type { ToolbarItem } from './types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 20)))

const items: ToolbarItem[] = [
  { id: 'a', group: 'history', label: 'Undo', run: () => undefined },
  { id: 'b', group: 'lists', label: 'Bulleted list', run: () => undefined },
  { id: 'c', group: 'marks', label: 'Bold', run: () => undefined },
  { id: 'd', group: 'marks', label: 'Italic', run: () => undefined },
]

function stubViewport(narrow: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: narrow,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

async function render() {
  const { editor, destroy } = createTestEditor({
    plugins: [{ id: 'text', extensions: [StarterKit] }],
    content: '<p>hello</p>',
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() =>
    root.render(
      <Toolbar
        editor={editor}
        items={items}
        blocks={new Map()}
        panels={[]}
        openPanels={new Set()}
        onTogglePanel={() => undefined}
      />,
    ),
  )
  await settle()
  return {
    el,
    unmount: () => {
      act(() => root.unmount())
      destroy()
    },
  }
}

const labelled = (el: HTMLElement, label: string) => el.querySelector<HTMLElement>(`[aria-label="${label}"]`)

afterEach(() => {
  document.body.innerHTML = ''
})

describe('toolbar at narrow widths', () => {
  it('keeps the first groups inline and puts the rest behind one overflow button', async () => {
    stubViewport(true)
    const { el, unmount } = await render()
    expect(labelled(el, 'Undo')).not.toBeNull()
    expect(labelled(el, 'Bulleted list')).not.toBeNull()
    expect(labelled(el, 'Bold')).toBeNull()
    const more = labelled(el, 'More tools')
    expect(more).not.toBeNull()
    act(() => more?.click())
    await settle()
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('Bold')
    expect(dialog?.textContent).toContain('Italic')
    unmount()
  })

  it('shows every control inline when there is room', async () => {
    stubViewport(false)
    const { el, unmount } = await render()
    for (const label of ['Undo', 'Bulleted list', 'Bold', 'Italic']) expect(labelled(el, label)).not.toBeNull()
    expect(labelled(el, 'More tools')).toBeNull()
    unmount()
  })
})
