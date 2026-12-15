import { Extension, type Editor } from '@tiptap/core'

/** Depth of the checklist item the caret sits in, or null when it is not in one. */
function taskItemDepth(editor: Editor): number | null {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'taskItem') return depth
  }
  return null
}

/** Ticks or unticks the checklist item under the caret. Returns false when the caret is not in one. */
export function toggleTaskItemAtCaret(editor: Editor): boolean {
  const depth = taskItemDepth(editor)
  if (depth === null) return false
  const { state, view } = editor
  const item = state.selection.$from.node(depth)
  const pos = state.selection.$from.before(depth)
  const tr = state.tr.setNodeMarkup(pos, undefined, { ...item.attrs, checked: item.attrs.checked !== true })
  view.dispatch(tr)
  return true
}

/** Checklist keys: Mod-Enter ticks or unticks the item under the caret, the way a to-do list expects. */
export const checklistKeys = Extension.create({
  name: 'checklistKeys',
  // Ahead of the starter keys so Mod-Enter ticks a to-do instead of inserting a line break.
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      'Mod-Enter': ({ editor }) => toggleTaskItemAtCaret(editor),
    }
  },
})
