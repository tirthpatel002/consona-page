import { Extension, type Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { useEffect, useRef, useState } from 'react'
import * as z from 'zod/mini'
import { blockPlugin, defineBlock, isBlockId, isJsonObject, type DocHeading } from '../../editor/core'
import { stripInlineFormatting } from '../toggle'
import './toc.css'

const tocSchema = z.object({})

type TocProps = z.infer<typeof tocSchema>

const tocTemplate = (): TocProps => ({})

export interface TocHeading extends DocHeading {
  readonly pos?: number
  readonly kind?: 'heading' | 'toggle'
}

const tocEditors = new WeakMap<Element, Editor>()
const editorListeners = new Set<() => void>()

function editorDom(editor: Editor): Element | null {
  try {
    return editor.view?.dom ?? null
  } catch {
    return null
  }
}

function registerTocEditor(editor: Editor) {
  const dom = editorDom(editor)
  if (!dom) return
  tocEditors.set(dom, editor)
  for (const listener of editorListeners) listener()
}

function unregisterTocEditor(editor: Editor) {
  const dom = editorDom(editor)
  if (dom) tocEditors.delete(dom)
}

/** Tracks live editor instances so Table of Contents can index toggle headings alongside standard headings. */
const tocEditorTracker = Extension.create({
  name: 'tocEditorTracker',
  onCreate() {
    registerTocEditor(this.editor)
  },
  onDestroy() {
    unregisterTocEditor(this.editor)
  },
})

function toggleHeadingLevel(rawProps: unknown): 1 | 2 | 3 | null {
  if (!isJsonObject(rawProps)) return null
  const level = rawProps.level
  return level === 1 || level === 2 || level === 3 ? level : null
}

function toggleHeadingText(rawProps: unknown): string {
  if (!isJsonObject(rawProps)) return ''
  return typeof rawProps.title === 'string' ? stripInlineFormatting(rawProps.title) : ''
}

/**
 * Collects headings and toggle headings (`toggleBlock` and legacy toggle embeds with `level: 1 | 2 | 3`)
 * in document order for Table of Contents rendering.
 */
export function collectDocHeadings(doc: PMNode): TocHeading[] {
  const headings: TocHeading[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const level = typeof node.attrs.level === 'number' ? node.attrs.level : 1
      const id = node.attrs.blockId
      headings.push({
        level,
        text: node.textContent,
        pos,
        kind: 'heading',
        ...(isBlockId(id) ? { id } : {}),
      })
      return true
    }
    if (node.type.name === 'toggleBlock') {
      const level = toggleHeadingLevel(node.attrs.props)
      if (level !== null) {
        const id = node.attrs.blockId
        headings.push({
          level,
          text: toggleHeadingText(node.attrs.props),
          pos,
          kind: 'toggle',
          ...(isBlockId(id) ? { id } : {}),
        })
      }
      return true
    }
    if (node.type.name === 'embedBlock' && node.attrs.blockType === 'toggle') {
      const level = toggleHeadingLevel(node.attrs.props)
      if (level !== null) {
        const id = node.attrs.blockId
        headings.push({
          level,
          text: toggleHeadingText(node.attrs.props),
          pos,
          kind: 'toggle',
          ...(isBlockId(id) ? { id } : {}),
        })
      }
      return true
    }
    return true
  })
  return headings
}

function scrollToHeading(heading: TocHeading, editor: Editor | null): boolean {
  if (isBlockId(heading.id)) {
    const byId = document.querySelector(`[data-block-id="${heading.id}"]`)
    if (byId) {
      byId.scrollIntoView({ block: 'center' })
      return true
    }
  }
  if (editor && !editor.isDestroyed && typeof heading.pos === 'number') {
    const dom = editor.view.nodeDOM(heading.pos)
    if (dom instanceof Element) {
      dom.scrollIntoView({ block: 'center' })
      return true
    }
  }
  return false
}

function Toc({ headings, editor }: { readonly headings: readonly TocHeading[]; readonly editor: Editor | null }) {
  if (headings.length === 0) return <p className="page-toc__empty">No headings on this page yet.</p>
  const min = Math.min(...headings.map((h) => h.level))
  return (
    <nav className="page-toc" aria-label="Table of contents">
      <ul className="page-toc__list">
        {headings.map((h, i) => {
          const navigable = isBlockId(h.id) || (editor !== null && typeof h.pos === 'number')
          return (
            <li
              key={h.id ?? `${String(h.pos ?? i)}-${i}`}
              className={`page-toc__item${h.kind === 'toggle' ? ' page-toc__item--toggle' : ''}`}
              data-heading-level={h.level}
              style={{ paddingLeft: `${String((h.level - min) * 1.25)}rem` }}
            >
              {navigable ? (
                <a
                  className="page-toc__link"
                  href={isBlockId(h.id) ? `#${h.id}` : `#heading-${String(i)}`}
                  onClick={(event) => {
                    if (scrollToHeading(h, editor)) event.preventDefault()
                  }}
                >
                  {h.text || 'Untitled heading'}
                </a>
              ) : (
                h.text || 'Untitled heading'
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** An outline of the page's headings and toggle headings, refreshed as they change. */
function TocView({
  docHeadings,
  onDocChange,
}: {
  readonly docHeadings?: () => readonly DocHeading[]
  readonly onDocChange?: (listener: () => void) => () => void
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [liveEditor, setLiveEditor] = useState<Editor | null>(null)
  const [, bump] = useState(0)

  useEffect(() => {
    const resolve = () => {
      const root = wrapRef.current?.closest('.ProseMirror')
      const found = root ? (tocEditors.get(root) ?? null) : null
      setLiveEditor((prev) => (prev === found ? prev : found))
    }
    resolve()
    editorListeners.add(resolve)
    return () => {
      editorListeners.delete(resolve)
    }
  }, [])

  useEffect(() => onDocChange?.(() => bump((n) => n + 1)), [onDocChange])

  useEffect(() => {
    if (!liveEditor) return
    const onTx = () => bump((n) => n + 1)
    liveEditor.on('transaction', onTx)
    return () => {
      liveEditor.off('transaction', onTx)
    }
  }, [liveEditor])

  const headings: readonly TocHeading[] =
    liveEditor && !liveEditor.isDestroyed ? collectDocHeadings(liveEditor.state.doc) : (docHeadings?.() ?? [])

  return (
    <div ref={wrapRef} className="page-toc__host">
      <Toc headings={headings} editor={liveEditor} />
    </div>
  )
}

export const tocBlock = defineBlock<TocProps>({
  type: 'toc',
  title: 'Table of contents',
  description: 'List of the page’s headings',
  keywords: ['toc', 'outline', 'contents', 'headings'],
  schema: tocSchema,
  template: tocTemplate,
  ops: { write: true, hint: 'no props; renders the page headings and toggle headings' },
  render: (_props, { docHeadings, onDocChange }) => <TocView docHeadings={docHeadings} onDocChange={onDocChange} />,
})

export const tocPlugin = blockPlugin(tocBlock, { extensions: [tocEditorTracker] })
