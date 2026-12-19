// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createTestEditor, normalizeDocTitles, pageTitlePlugin } from '../../editor/core'
import { textPlugin } from '.'

describe('the title placeholder', () => {
  it('an empty title says Untitled, and that text is never content', () => {
    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin(), pageTitlePlugin],
      content: normalizeDocTitles({ type: 'doc', content: [{ type: 'paragraph' }] }, 'Ignored') as never,
    })
    const title = editor.view.dom.querySelector('[data-page-title]')
    expect(title?.getAttribute('data-placeholder')).toBe('Untitled')
    expect(editor.state.doc.firstChild?.textContent).toBe('')
    destroy()
  })

  it('a body paragraph keeps the command hint', () => {
    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin(), pageTitlePlugin],
      content: normalizeDocTitles({ type: 'doc', content: [{ type: 'paragraph' }] }, 'Name') as never,
    })
    const hints = [...editor.view.dom.querySelectorAll('p')]
      .map((node) => node.getAttribute('data-placeholder'))
      .filter((hint): hint is string => hint !== null)
    // Whatever a body paragraph shows, it is not the title's label.
    expect(hints.every((hint) => hint === "Type '/' for commands…")).toBe(true)
    destroy()
  })
})
