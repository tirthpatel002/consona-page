import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import type { PagePlugin } from '../../editor/core'
import { codeBlockExtension } from './codeBlock'
import { textSlashItems } from './slashItems'
import { textToolbarItems } from './toolbarItems'
import { turnIntoConversions } from './turnInto'

export interface TextPluginOptions {
  readonly placeholder?: string
}

/** Rich text (bullet/numbered lists come from the lists plugin, which must be composed too): paragraphs, headings, lists, marks, markdown input rules (StarterKit), placeholder, "Turn into". */
/** What an empty block shows. The page's title is a field waiting for its name, not another body block. */
export const placeholderFor =
  (paragraphPlaceholder: string) =>
  ({ node }: { node: { type: { name: string } } }): string =>
    node.type.name === 'pageTitle' ? 'Untitled' : paragraphPlaceholder

export function textPlugin({ placeholder = "Type '/' for commands…" }: TextPluginOptions = {}): PagePlugin {
  return {
    id: 'text',
    extensions: [
      StarterKit.configure({ link: { openOnClick: false }, bulletList: false, orderedList: false, codeBlock: false }),
      codeBlockExtension,
      Placeholder.configure({ placeholder: placeholderFor(placeholder) }),
    ],
    toolbarItems: textToolbarItems,
    slashItems: textSlashItems,
    turnInto: turnIntoConversions,
  }
}
