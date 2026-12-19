import { InputRule, mergeAttributes, Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import { BLOCK_SLASH_GROUP, Popover, type PagePlugin } from '../../editor/core'
import { EquationPreview, renderLatex } from './Equation'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlineEquation: {
      /** Inserts an inline LaTeX equation at the current selection. */
      insertInlineEquation: (latex?: string) => ReturnType
    }
  }
}

/**
 * Unambiguous `$...$` inline math input rule:
 * - Never preceded by `$` (display math `$$`) or `\` (escaped `\$`)
 * - Never opens or closes with whitespace (avoids currency ranges like `$5 and $10`)
 * - Rejects pure whitespace or empty `$$`
 */
export const INLINE_EQUATION_INPUT_REGEX = /(?:^|[^$\\])\$([^\s$](?:[^$\n]*?[^\s$])?)\$$/

function InlineEquationView({ node, editor, updateAttributes }: ReactNodeViewProps) {
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : ''
  const [editable, setEditable] = useState(editor.isEditable)
  const [open, setOpen] = useState(() => editor.isEditable && latex.trim() === '')
  const [draft, setDraft] = useState(latex)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const sync = () => setEditable(editor.isEditable)
    editor.on('transaction', sync)
    editor.on('update', sync)
    return () => {
      editor.off('transaction', sync)
      editor.off('update', sync)
    }
  }, [editor])

  useEffect(() => {
    if (open) {
      queueMicrotask(() => inputRef.current?.focus())
    }
  }, [open])

  const commit = (next: string) => {
    const trimmed = next.trim()
    updateAttributes({ latex: trimmed })
    setOpen(false)
  }

  const rendered = latex.trim() ? renderLatex(latex, false) : null

  if (!editable) {
    if (!latex.trim()) return <NodeViewWrapper as="span" className="page-inline-equation page-inline-equation--empty" />
    if (rendered?.error) {
      return (
        <NodeViewWrapper as="span" className="page-inline-equation page-inline-equation--error" role="alert">
          <code>{latex}</code>
        </NodeViewWrapper>
      )
    }
    return (
      <NodeViewWrapper as="span" className="page-inline-equation">
        <span dangerouslySetInnerHTML={{ __html: rendered?.html ?? '' }} />
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper as="span" className="page-inline-equation" data-inline-equation="">
      <Popover
        label="Inline equation editor"
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen) setDraft(latex)
          setOpen(nextOpen)
        }}
        className="page-inline-equation__popover"
        trigger={({ open: isOpen, toggle }) => (
          <button
            type="button"
            className={`page-inline-equation__trigger${rendered?.error ? ' is-error' : ''}${latex.trim() === '' ? ' is-empty' : ''}`}
            aria-label={latex.trim() ? `Edit inline equation ${latex}` : 'Edit inline equation'}
            aria-expanded={isOpen}
            data-block-ui=""
            onMouseDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
            }}
            onClick={(event) => {
              event.stopPropagation()
              if (!isOpen) setDraft(latex)
              toggle(event)
            }}
          >
            {latex.trim() === '' ? (
              <span className="page-inline-equation__placeholder">f(x)</span>
            ) : rendered?.error ? (
              <code>{latex}</code>
            ) : (
              <span dangerouslySetInnerHTML={{ __html: rendered?.html ?? '' }} />
            )}
          </button>
        )}
      >
        <div className="page-inline-equation__panel" data-block-ui="">
          <div className="page-inline-equation__preview" aria-live="polite" data-testid="inline-equation-live-preview">
            <EquationPreview latex={draft} displayMode={false} emptyLabel="Live preview…" />
          </div>
          <div className="page-inline-equation__controls">
            <input
              ref={inputRef}
              type="text"
              className="page-inline-equation__input"
              aria-label="Inline equation LaTeX"
              placeholder="e.g. E = mc^2"
              value={draft}
              onChange={(event) => setDraft(event.currentTarget.value)}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commit(draft)
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setDraft(latex)
                  setOpen(false)
                }
              }}
            />
            <button type="button" className="page-inline-equation__done" onClick={() => commit(draft)}>
              Done
            </button>
          </div>
        </div>
      </Popover>
    </NodeViewWrapper>
  )
}

/** Inline LaTeX math node (`$...$` input rule + popover editor with live KaTeX preview). */
export const InlineEquation = Node.create({
  name: 'inlineEquation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-latex') ?? '',
        renderHTML: (attributes) => ({ 'data-latex': String(attributes.latex ?? '') }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-inline-equation]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-inline-equation': '' })]
  },

  addCommands() {
    return {
      insertInlineEquation:
        (latex = '') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { latex },
          }),
    }
  },

  addInputRules() {
    return [
      new InputRule({
        find: INLINE_EQUATION_INPUT_REGEX,
        handler: ({ state, range, match }) => {
          const full = match[0]
          const latex = match[1]?.trim()
          if (!latex) return null
          // If the match captured a leading separator character before `$`, leave it untouched.
          const startsWithDollar = full.startsWith('$')
          const from = startsWithDollar ? range.from : range.from + 1
          const to = range.to
          const node = this.type.create({ latex })
          state.tr.replaceWith(from, to, node)
        },
      }),
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineEquationView, {
      as: 'span',
      stopEvent: ({ event }) => {
        const target = event.target
        return target instanceof Element && target.closest('[data-block-ui]') !== null
      },
    })
  },
})

export const inlineEquationPlugin: PagePlugin = {
  id: 'inline-equation',
  extensions: [InlineEquation],
  slashItems: [
    {
      id: 'equation:inline',
      group: BLOCK_SLASH_GROUP,
      title: 'Inline equation',
      description: 'Inline KaTeX math expression',
      keywords: ['inline', 'math', 'latex', 'katex', 'equation', 'formula'],
      run: (editor) => {
        editor.commands.insertInlineEquation('')
      },
    },
  ],
}
