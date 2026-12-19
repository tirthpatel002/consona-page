// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createTestEditor } from '../../editor/core'
import { textPlugin } from '../text'
import { listsPlugin } from '.'

const taskList = (checked: boolean, text: string) => ({
  type: 'doc',
  content: [
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked },
          content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
        },
      ],
    },
  ],
})

const make = (checked: boolean, text = 'one') =>
  createTestEditor({ plugins: [textPlugin(), listsPlugin], content: taskList(checked, text) })

const checkedOf = (editor: ReturnType<typeof make>['editor']): boolean[] => {
  const out: boolean[] = []
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'taskItem') out.push(node.attrs.checked === true)
    return true
  })
  return out
}

/** Put the caret inside the first checklist item's text. */
const caretInItem = (editor: ReturnType<typeof make>['editor']) => {
  let at = -1
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === 'paragraph') at = pos + 2
    return true
  })
  editor.commands.setTextSelection(at)
}

describe('checklist keys', () => {
  it('Mod-Enter ticks and unticks the item under the caret', () => {
    const { editor, destroy } = make(false)
    caretInItem(editor)
    expect(editor.commands.keyboardShortcut('Mod-Enter')).toBe(true)
    expect(checkedOf(editor)).toEqual([true])
    editor.commands.keyboardShortcut('Mod-Enter')
    expect(checkedOf(editor)).toEqual([false])
    destroy()
  })
})
