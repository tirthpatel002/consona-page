// @vitest-environment jsdom
import { EditorContent } from '@tiptap/react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createTestEditor } from '../../editor/core'
import { textPlugin } from '.'
import { filterCodeLanguages } from './codeLanguages'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 40)))

afterEach(() => {
  document.body.innerHTML = ''
})

const setInputValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('Code block enhancements', () => {
  it('filters common languages by name, id, and alias', () => {
    expect(filterCodeLanguages('ts').map((l) => l.id)).toContain('typescript')
    expect(filterCodeLanguages('docker').map((l) => l.id)).toContain('docker')
    expect(filterCodeLanguages('gql').map((l) => l.id)).toContain('graphql')
    expect(filterCodeLanguages('rust').map((l) => l.id)).toEqual(['rust'])
  })

  it('supports searchable language dropdown, wrap toggle, line numbers toggle, and persisted caption', async () => {
    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin()],
      content: {
        type: 'doc',
        content: [
          {
            type: 'codeBlock',
            attrs: { language: 'javascript' },
            content: [{ type: 'text', text: 'const a = 1\nconst b = 2\nconst c = 3' }],
          },
        ],
      },
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<EditorContent editor={editor} />))
    await settle()

    // Open searchable language selector dropdown and switch to Rust.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Select language"]')?.click()
    })
    await settle()
    const search = document.body.querySelector<HTMLInputElement>('[aria-label="Search language"]')
    expect(search).not.toBeNull()
    if (search) {
      act(() => setInputValue(search, 'rust'))
      await settle()
    }
    const options = [...document.body.querySelectorAll<HTMLButtonElement>('[role="option"]')]
    expect(options).toHaveLength(1)
    expect(options[0].textContent).toContain('Rust')
    act(() => options[0].click())
    await settle()
    expect(editor.state.doc.firstChild?.attrs.language).toBe('rust')

    // Toggle Wrap code.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Wrap code"]')?.click()
    })
    await settle()
    expect(editor.state.doc.firstChild?.attrs.wrap).toBe(true)
    expect(editor.view.dom.querySelector('[data-wrap="true"]')).not.toBeNull()

    // Toggle Line numbers.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Line numbers"]')?.click()
    })
    await settle()
    expect(editor.state.doc.firstChild?.attrs.lineNumbers).toBe(true)
    const lineNums = [...editor.view.dom.querySelectorAll('.page-code-block__line-number')]
    expect(lineNums.map((el) => el.textContent)).toEqual(['1', '2', '3'])

    // Edit caption below the code block.
    const captionInput = editor.view.dom.querySelector<HTMLInputElement>('[aria-label="Code caption"]')
    expect(captionInput).not.toBeNull()
    if (captionInput) {
      act(() => setInputValue(captionInput, 'Example snippet'))
      await settle()
    }
    expect(editor.state.doc.firstChild?.attrs.caption).toBe('Example snippet')

    // HTML round-trip persists language, wrap, lineNumbers, and caption.
    const html = editor.getHTML()
    expect(html).toContain('data-wrap="true"')
    expect(html).toContain('data-line-numbers="true"')
    expect(html).toContain('data-caption="Example snippet"')
    editor.commands.setContent(html)
    expect(editor.state.doc.firstChild?.attrs).toMatchObject({
      language: 'rust',
      wrap: true,
      lineNumbers: true,
      caption: 'Example snippet',
    })

    // Read-only renders static caption and hides edit toggles.
    act(() => {
      editor.setEditable(false)
    })
    await settle()
    expect(editor.view.dom.querySelector('.page-code-block__caption')?.textContent).toBe('Example snippet')
    expect(editor.view.dom.querySelector('[aria-label="Select language"]')).toBeNull()
    expect(editor.view.dom.querySelector('[aria-label="Wrap code"]')).toBeNull()

    act(() => root.unmount())
    destroy()
  })
})
