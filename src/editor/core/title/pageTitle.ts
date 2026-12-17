import { Extension, Node, mergeAttributes } from '@tiptap/core'
import { Document } from '@tiptap/extension-document'

export const PAGE_TITLE_NODE = 'pageTitle'

/**
 * The page's own title, as a role in the document rather than "the first block happens to be bigger".
 *
 * A title is not a heading: a heading-1 typed at the top of a page stays a heading-1, and the title stays the
 * title. The node is not in the `block` group, so it cannot be nested inside a container, and the document's
 * content expression names it explicitly.
 */
export const PageTitle = Node.create({
  name: PAGE_TITLE_NODE,
  content: 'inline*',
  defining: true,
  isolating: true,
  parseHTML: () => [{ tag: 'h1[data-page-title]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'h1',
    mergeAttributes(HTMLAttributes, { 'data-page-title': '', class: 'page-title-block' }),
    0,
  ],
})

/**
 * The document is a title plus ordinary blocks. Deliberately tolerant: the schema accepts a document without a
 * title (or with one out of place) so nothing is ever coerced into the title role while parsing. The invariant
 * "exactly one title, first" is kept in the data layer (`normalizeDocTitles`), which runs on every load and is
 * where a leading heading-1 stays a heading-1 instead of being promoted.
 */
export const PageDocument = Document.extend({ content: `(${PAGE_TITLE_NODE} | block)+` })
