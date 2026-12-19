import type { JSONContent } from '@tiptap/core'

export interface DocumentTextStats {
  readonly words: number
  readonly chars: number
}

function collectNodeText(node: JSONContent, parts: string[]): void {
  if (node.type === 'text' && typeof node.text === 'string') {
    parts.push(node.text)
    return
  }
  if (node.type === 'mention') {
    const label = typeof node.attrs?.label === 'string' ? node.attrs.label.trim() : ''
    if (label) parts.push(label)
    return
  }
  const children = node.content
  if (!children || children.length === 0) return
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i]
    if (!child) continue
    const before = parts.length
    collectNodeText(child, parts)
    // Separate sibling blocks so adjacent paragraphs don't fuse words together.
    if (parts.length > before && child.type !== 'text' && child.type !== 'mention' && child.type !== 'hardBreak') {
      parts.push('\n')
    }
  }
}

/** Computes live word and character counts for a Tiptap JSON document. */
export function countDocumentText(doc: JSONContent | null | undefined): DocumentTextStats {
  if (!doc) return { words: 0, chars: 0 }
  const parts: string[] = []
  collectNodeText(doc, parts)
  const joined = parts.join('')
  const trimmed = joined.trim()
  const words = trimmed === '' ? 0 : trimmed.split(/\s+/).length
  const chars = joined.replace(/\n+/g, ' ').trim().length
  return { words, chars }
}
