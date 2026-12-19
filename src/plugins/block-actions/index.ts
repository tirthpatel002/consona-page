import { Extension, type Editor } from '@tiptap/core'
import {
  BLOCK_COLOR_OPTIONS,
  COLOR_SECTION,
  isBlockId,
  selectedBlockPositions,
  setBlockColor,
  type BlockAction,
  type PagePlugin,
} from '../../editor/core'
import { copyBlockLink, getBlockActionsHost } from './host'
import { deleteBlock, duplicateBlock, moveBlockOp, replaceBlockWithPage } from './operations'

export { blockLinkHash, copyBlockLink, getBlockActionsHost, setBlockActionsHost } from './host'
export type { BlockActionsHost, TurnIntoPageInput } from './host'
export { deleteBlock, duplicateBlock, moveBlockOp, replaceBlockWithPage } from './operations'

function targetPositions(editor: Editor, pos: number): readonly number[] {
  const selection = selectedBlockPositions(editor)
  if (selection && selection.length > 1 && selection.includes(pos)) return selection
  return [pos]
}

const colorActions: readonly BlockAction[] = [
  ...BLOCK_COLOR_OPTIONS.map((option): BlockAction => ({
    id: `block:fg-${option.id ?? 'default'}`,
    label: `${option.label} text`,
    section: COLOR_SECTION,
    swatch: { kind: 'fg', color: option.id },
    keywords: ['color', 'colour', 'text', 'font', option.label.toLowerCase()],
    run: ({ editor, pos }) => {
      setBlockColor.run(editor, targetPositions(editor, pos), 'text', option.id)
    },
  })),
  ...BLOCK_COLOR_OPTIONS.map((option): BlockAction => ({
    id: `block:bg-${option.id ?? 'default'}`,
    label: `${option.label} background`,
    section: COLOR_SECTION,
    swatch: { kind: 'bg', color: option.id },
    keywords: ['color', 'colour', 'background', 'highlight', 'fill', option.label.toLowerCase()],
    run: ({ editor, pos }) => {
      setBlockColor.run(editor, targetPositions(editor, pos), 'background', option.id)
    },
  })),
]

const duplicateShortcutExtension = Extension.create({
  name: 'blockActionsShortcuts',
  addKeyboardShortcuts() {
    return {
      'Mod-d': () => {
        const { selection } = this.editor.state
        if (selection.$from.depth < 1) return false
        const pos = selection.$from.before(1)
        return duplicateBlock.run(this.editor, pos)
      },
    }
  },
})

function deriveTitle(text: string): string {
  const firstLine = text.split('\n')[0]?.trim() ?? ''
  return firstLine.slice(0, 120) || 'Untitled'
}

/** Generic block-menu actions available on every top-level block (text, lists, tables, embeds). */
export const blockActionsPlugin: PagePlugin = {
  id: 'block-actions',
  extensions: [duplicateShortcutExtension],
  blockActions: [
    ...colorActions,
    {
      id: 'block:duplicate',
      label: 'Duplicate',
      shortcut: '⌘D',
      keywords: ['duplicate', 'clone', 'copy'],
      run: ({ editor, pos }) => void duplicateBlock.run(editor, pos),
    },
    {
      id: 'block:copy-link',
      label: 'Copy link to block',
      shortcut: '⌥⇧L',
      keywords: ['copy', 'link', 'anchor', 'url', 'permalink'],
      appliesTo: (target) => isBlockId(target.node.attrs.blockId),
      run: ({ node }) => {
        const blockId = node.attrs.blockId
        if (isBlockId(blockId)) void copyBlockLink(blockId)
      },
    },
    {
      id: 'block:turn-into-page',
      label: 'Turn into page',
      keywords: ['page', 'subpage', 'child', 'convert', 'extract'],
      appliesTo: (target) => Boolean(getBlockActionsHost()?.turnIntoPage) && target.nodeType !== 'pageTitle',
      run: ({ editor, pos, node }) => {
        const host = getBlockActionsHost()
        if (!host?.turnIntoPage) return
        const title = deriveTitle(node.textContent)
        const blockJson = node.toJSON()
        const content = { type: 'doc', content: [blockJson] }
        const blockId = isBlockId(node.attrs.blockId) ? node.attrs.blockId : null
        void host
          .turnIntoPage({
            title,
            content,
            parentPageId: host.getCurrentPageId?.() ?? null,
          })
          .then((pageId) => {
            if (!pageId || editor.isDestroyed) {
              host.onNotify?.('Could not create page from block', 'error')
              return
            }
            // Locate the block by blockId in case the doc shifted while awaiting page creation.
            let replacePos = pos
            if (blockId) {
              editor.state.doc.descendants((candidate, candidatePos) => {
                if (candidate.attrs.blockId === blockId) {
                  replacePos = candidatePos
                  return false
                }
                return true
              })
            }
            replaceBlockWithPage.run(editor, replacePos, pageId, title)
            host.onNotify?.(`Turned into page "${title}"`)
          })
          .catch(() => {
            host.onNotify?.('Could not create page from block', 'error')
          })
      },
    },
    {
      id: 'block:move-up',
      label: 'Move up',
      shortcut: '⌥↑',
      keywords: ['move', 'up', 'reorder'],
      run: ({ editor, pos }) => void moveBlockOp.run(editor, pos, 'up'),
    },
    {
      id: 'block:move-down',
      label: 'Move down',
      shortcut: '⌥↓',
      keywords: ['move', 'down', 'reorder'],
      run: ({ editor, pos }) => void moveBlockOp.run(editor, pos, 'down'),
    },
    {
      id: 'block:delete',
      label: 'Delete',
      shortcut: 'Del',
      keywords: ['delete', 'remove', 'trash'],
      danger: true,
      run: ({ editor, pos }) => void deleteBlock.run(editor, pos),
    },
  ],
}
