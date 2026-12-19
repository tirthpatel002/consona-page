// @vitest-environment jsdom
import { EditorContent } from '@tiptap/react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { containerPlugin, createTestEditor } from '../../editor/core'
import { textPlugin } from '../../plugins/text'
import { Callout } from './Callout'
import { calloutContainer } from './container'
import { CALLOUT_VARIANTS } from './model'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mount = (onEdit?: (field: 'title' | 'body', next: string) => boolean) => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(<Callout variant="info" title="T" body="B" onEdit={onEdit} />))
  return { host, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('Callout inline editing', () => {
  it('is plain text when not editable', () => {
    const { host, unmount } = mount()
    expect(host.querySelector('[contenteditable]')).toBeNull()
    expect(host.textContent).toContain('B')
    unmount()
  })

  it('commits a changed field once on blur and reverts when rejected', () => {
    const onEdit = vi.fn((_field: 'title' | 'body', next: string) => next !== '')
    const { host, unmount } = mount(onEdit)
    const body = host.querySelector<HTMLElement>('[aria-label="Callout text"]')
    if (!body) throw new Error('callout body field missing')
    act(() => {
      body.focus()
      body.textContent = 'new text'
      body.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(onEdit).toHaveBeenCalledWith('body', 'new text')
    expect(onEdit).toHaveBeenCalledTimes(1)
    act(() => {
      body.textContent = ''
      body.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    expect(body.textContent).toBe('B')
    unmount()
  })
})

describe('Callout container icon and color picker', () => {
  it('supports all 12 variants and interactive Lucide icon / emoji / color picking', async () => {
    expect(CALLOUT_VARIANTS).toEqual([
      'info',
      'success',
      'warning',
      'danger',
      'neutral',
      'purple',
      'orange',
      'pink',
      'blue',
      'green',
      'yellow',
      'gray',
    ])

    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin(), containerPlugin(calloutContainer)],
      content: {
        type: 'doc',
        content: [
          {
            type: 'calloutBlock',
            attrs: { props: { variant: 'info', title: 'Heads up' } },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Details' }] }],
          },
        ],
      },
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<EditorContent editor={editor} />))
    await act(() => new Promise<void>((r) => setTimeout(r, 30)))

    // Open picker from the icon button.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Change callout icon and color"]')?.click()
    })
    await act(() => new Promise<void>((r) => setTimeout(r, 30)))

    // Pick purple color variant.
    act(() => {
      document.body.querySelector<HTMLButtonElement>('[aria-label="Color purple"]')?.click()
    })
    await act(() => new Promise<void>((r) => setTimeout(r, 30)))
    expect(editor.state.doc.firstChild?.attrs.props).toMatchObject({ variant: 'purple' })
    expect(editor.view.dom.querySelector('.page-callout--purple')).not.toBeNull()

    // Pick emoji icon.
    const rocketBtn = [...document.body.querySelectorAll<HTMLButtonElement>('.page-callout__picker-item')].find(
      (b) => b.getAttribute('aria-label') === 'Emoji 🚀',
    )
    expect(rocketBtn).toBeDefined()
    act(() => {
      rocketBtn?.click()
    })
    await act(() => new Promise<void>((r) => setTimeout(r, 30)))
    expect(editor.state.doc.firstChild?.attrs.props).toMatchObject({ variant: 'purple', icon: '🚀' })
    expect(editor.view.dom.querySelector('.page-callout__emoji')?.textContent).toBe('🚀')

    // Pick Lucide icon.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Change callout icon and color"]')?.click()
    })
    await act(() => new Promise<void>((r) => setTimeout(r, 30)))
    act(() => {
      document.body.querySelector<HTMLButtonElement>('[aria-label="Icon lightbulb"]')?.click()
    })
    await act(() => new Promise<void>((r) => setTimeout(r, 30)))
    expect(editor.state.doc.firstChild?.attrs.props).toMatchObject({ icon: 'lucide:lightbulb' })

    // Read-only mode hides picker trigger button.
    act(() => {
      editor.commands.setPageLocked(true)
    })
    await act(() => new Promise<void>((r) => setTimeout(r, 30)))
    expect(editor.view.dom.querySelector('[aria-label="Change callout icon and color"]')).toBeNull()

    act(() => root.unmount())
    destroy()
  })
})
