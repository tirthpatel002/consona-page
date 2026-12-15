// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createTestEditor, plainHtml, typeText } from '../../editor/core'
import { textPlugin } from '.'
import { listsPlugin } from '../lists'

const make = (content = '<p></p>') => createTestEditor({ plugins: [textPlugin(), listsPlugin], content })

describe('markdown blocks', () => {
  it('"> " starts a quote', () => {
    const { editor, destroy } = make()
    editor.commands.focus('start')
    typeText(editor, '> quoted')
    expect(plainHtml(editor)).toContain('<blockquote>')
    destroy()
  })

  it('"# " to "### " start headings, and Enter after a heading starts a paragraph', () => {
    const { editor, destroy } = make()
    editor.commands.focus('start')
    typeText(editor, '## Section')
    expect(plainHtml(editor)).toContain('<h2>')
    editor.commands.focus('end')
    editor.commands.keyboardShortcut('Enter')
    typeText(editor, 'body')
    expect(plainHtml(editor)).toContain('<p>body</p>')
    destroy()
  })
})
