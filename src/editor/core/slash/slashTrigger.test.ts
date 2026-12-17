// @vitest-environment jsdom
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it } from 'vitest'
import { createTestEditor } from '..'
import { slashAllowedAt, slashTrigger } from './slashExtension'

const make = (content: string) => createTestEditor({ plugins: [{ id: 'text', extensions: [StarterKit] }], content })

/** Position of the first "/" in the document. */
const slashPos = (editor: ReturnType<typeof make>['editor']): number => {
  let found = -1
  editor.state.doc.descendants((node, pos) => {
    if (found >= 0) return false
    if (node.isText && node.text?.includes('/')) found = pos + (node.text?.indexOf('/') ?? 0)
    return true
  })
  return found
}

describe('slash trigger', () => {
  it('keeps spaces in the query so "/table of contents" reaches the menu', () => {
    // Without allowSpaces the menu closes on the first space and the text lands as plain typing.
    expect(slashTrigger.allowSpaces).toBe(true)
    expect(slashTrigger.char).toBe('/')
  })

  it('opens at the start of a block', () => {
    const { editor, destroy } = make('<p>/</p>')
    expect(slashAllowedAt(editor.state.doc, slashPos(editor))).toBe(true)
    destroy()
  })

  it('opens after whitespace', () => {
    const { editor, destroy } = make('<p>some text /</p>')
    expect(slashAllowedAt(editor.state.doc, slashPos(editor))).toBe(true)
    destroy()
  })

  it('does not open inside a word', () => {
    const { editor, destroy } = make('<p>their/bullet reconciliation job</p>')
    expect(slashAllowedAt(editor.state.doc, slashPos(editor))).toBe(false)
    destroy()
  })

  it('opens after a space even when text follows the caret', () => {
    // The caret sits at the start of a word in a sentence: still after whitespace, so the menu is the right UI.
    const { editor, destroy } = make('<p>their /bulletreconciliation job</p>')
    expect(slashAllowedAt(editor.state.doc, slashPos(editor))).toBe(true)
    destroy()
  })

  it('does not open in a code block', () => {
    const { editor, destroy } = make('<pre><code>a / b</code></pre>')
    expect(slashAllowedAt(editor.state.doc, slashPos(editor))).toBe(false)
    destroy()
  })
})
