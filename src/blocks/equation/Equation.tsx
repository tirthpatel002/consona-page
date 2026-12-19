import katex from 'katex'
import { useState } from 'react'
import { EditableText } from '../callout/EditableText'

export interface EquationViewProps {
  readonly latex: string
  /** Set when the equation can be edited in place; commits the LaTeX source as one update. Returns false to reject. */
  readonly onEdit?: (next: string) => boolean
}

export interface RenderedLatex {
  readonly html?: string
  readonly error?: string
}

export function renderLatex(latex: string, displayMode = true): RenderedLatex {
  try {
    return { html: katex.renderToString(latex, { displayMode, throwOnError: true }) }
  } catch (error) {
    return { error: error instanceof Error ? error.message.replace(/^KaTeX parse error: /, '') : 'Invalid equation' }
  }
}

/** Rendered KaTeX by default; click to edit LaTeX source with a live KaTeX preview panel. */
export function Equation({ latex, onEdit }: EquationViewProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(latex)

  if (onEdit && editing) {
    return (
      <div className="page-edit-shell page-equation page-equation--editing">
        <div className="page-equation__live-preview" aria-live="polite" data-testid="equation-live-preview">
          <EquationPreview latex={draft} emptyLabel="Preview appears as you type…" />
        </div>
        <div className="page-equation__editor-row">
          <EditableText
            value={latex}
            label="Equation LaTeX"
            className="page-equation__field page-edit-field"
            multiline
            autoFocus
            placeholder="Type LaTeX, e.g. \\frac{a}{b}"
            onChange={(next) => setDraft(next)}
            onFinish={() => setEditing(false)}
            onCommit={(next) => (next === latex ? true : onEdit(next))}
          />
        </div>
      </div>
    )
  }
  if (onEdit) {
    return (
      <button
        type="button"
        className="page-equation page-equation--interactive page-interactive-target"
        aria-label="Edit equation"
        onClick={() => {
          setDraft(latex)
          setEditing(true)
        }}
      >
        <EquationPreview latex={latex} emptyLabel="Click to add equation" />
      </button>
    )
  }
  if (latex.trim() === '') return null
  return <EquationPreview latex={latex} />
}

export function EquationPreview({
  latex,
  displayMode = true,
  emptyLabel = 'Empty equation',
}: {
  readonly latex: string
  readonly displayMode?: boolean
  readonly emptyLabel?: string
}) {
  if (latex.trim() === '') return <div className="page-equation page-equation--empty">{emptyLabel}</div>
  const rendered = renderLatex(latex, displayMode)
  if (rendered.error) {
    return (
      <div className="page-equation page-equation--error" role="alert">
        <code>{latex}</code>
        <small>{rendered.error}</small>
      </div>
    )
  }
  return <div className="page-equation" dangerouslySetInnerHTML={{ __html: rendered.html ?? '' }} />
}
