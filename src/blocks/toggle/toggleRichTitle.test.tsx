// @vitest-environment jsdom
import { EditorContent } from '@tiptap/react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { containerPlugin, createTestEditor } from '../../editor/core'
import { textPlugin } from '../../plugins/text'
import { toggleContainer } from './container'
import { parseInlineRichText, stripInlineFormatting } from './inlineTitle'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('Toggle rich inline title', () => {
  it('parses bold, italic, code, strike, and safe links while rejecting unsafe link schemes', () => {
    const parsed = parseInlineRichText(
      '**Bold** *Italic* `code` ~~old~~ [Docs](https://example.com) [Bad](javascript:alert(1))',
    )
    expect(parsed.some((s) => s.kind === 'bold' && s.text === 'Bold')).toBe(true)
    expect(parsed.some((s) => s.kind === 'italic' && s.text === 'Italic')).toBe(true)
    expect(parsed.some((s) => s.kind === 'code' && s.text === 'code')).toBe(true)
    expect(parsed.some((s) => s.kind === 'strike' && s.text === 'old')).toBe(true)
    expect(parsed.some((s) => s.kind === 'link' && s.href === 'https://example.com')).toBe(true)
    expect(parsed.some((s) => s.kind === 'link' && s.href.includes('javascript:'))).toBe(false)
    expect(stripInlineFormatting('**Bold** [Docs](https://example.com)')).toBe('Bold Docs')
  })

  it('renders formatted inline title and supports formatting bar edits inside toggleContainer', async () => {
    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin(), containerPlugin(toggleContainer)],
      content: {
        type: 'doc',
        content: [
          {
            type: 'toggleBlock',
            attrs: { props: { open: true, level: 2, title: '**Summary** see [Guide](https://example.com)' } },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body text' }] }],
          },
        ],
      },
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<EditorContent editor={editor} />))
    await settle()

    expect(editor.view.dom.querySelector('.page-toggle-embed__title strong')?.textContent).toBe('Summary')
    const link = editor.view.dom.querySelector<HTMLAnchorElement>('.page-toggle-embed__link')
    expect(link?.getAttribute('href')).toBe('https://example.com')
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer')

    // Click title to enter edit mode and verify formatting toolbar appears.
    act(() => {
      editor.view.dom.querySelector<HTMLElement>('.page-toggle-embed__title--interactive')?.click()
    })
    await settle()
    expect(editor.view.dom.querySelector('[aria-label="Toggle title formatting"]')).not.toBeNull()

    // Try inserting an unsafe URL in the link input -> rejected cleanly.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Insert link"]')?.click()
    })
    await settle()
    const urlInput = editor.view.dom.querySelector<HTMLInputElement>('[aria-label="Toggle link URL"]')
    expect(urlInput).not.toBeNull()
    if (urlInput) {
      act(() => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        setter?.call(urlInput, 'javascript:alert(1)')
        urlInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      act(() => {
        editor.view.dom.querySelector<HTMLButtonElement>('.page-toggle-embed__link-apply')?.click()
      })
      await settle()
      expect(editor.view.dom.querySelector('.page-toggle-embed__link-error')).not.toBeNull()
    }

    act(() => root.unmount())
    destroy()
  })
})
