import { useEffect, type ReactNode } from 'react'
import { propertyType } from '../properties'
import type { Property, StoredRow, OpenPagesIn } from '../types'
import { CellEditor } from './cells'

export interface PeekProps {
  readonly mode: OpenPagesIn
  readonly row: StoredRow
  readonly properties: readonly Property[]
  readonly locked?: boolean
  /** The row's page body from the host, when it has one. */
  readonly body?: ReactNode
  readonly onCell: (property: Property, value: unknown) => void
  readonly onMode: (mode: OpenPagesIn) => void
  readonly onClose: () => void
}

/** A row opened as a page: side peek, center peek, or full page inside the block. Escape closes it. */
export function RowPeek({ mode, row, properties, locked = false, body, onCell, onMode, onClose }: PeekProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && mode !== 'full') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [mode, onClose])

  const title = properties.find((p) => p.type === 'title')
  const rest = properties.filter((p) => p.type !== 'title')
  const panel = (
    <section
      className={`page-db__peek page-db__peek--${mode}`}
      role="dialog"
      aria-modal={mode === 'center'}
      aria-label="Row page"
    >
      <header className="page-db__peek-bar">
        <span className="page-db__peek-modes" role="group" aria-label="Open as">
          {(['side', 'center', 'full'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`page-db__btn${mode === m ? ' is-active' : ''}`}
              aria-pressed={mode === m}
              onClick={() => {
                onMode(m)
              }}
            >
              {m === 'side' ? 'Side' : m === 'center' ? 'Center' : 'Full'}
            </button>
          ))}
        </span>
        <button type="button" className="page-db__btn" onClick={onClose}>
          {mode === 'full' ? 'Back' : 'Close'}
        </button>
      </header>
      <div className="page-db__peek-body" key={row.id}>
        {title ? (
          <h2 className="page-db__peek-title">
            <CellEditor property={title} row={row} disabled={locked} onCommit={(v) => onCell(title, v)} />
          </h2>
        ) : null}
        <dl className="page-db__peek-props">
          {rest.map((p) => (
            <div key={p.id} className="page-db__peek-prop" data-prop={p.name}>
              <dt>{p.name}</dt>
              <dd>
                <CellEditor
                  property={p}
                  row={row}
                  disabled={locked || propertyType(p.type).readOnly}
                  onCommit={(v) => onCell(p, v)}
                />
              </dd>
            </div>
          ))}
        </dl>
        {body ? <div className="page-db__peek-page">{body}</div> : null}
      </div>
    </section>
  )
  if (mode === 'center') {
    return (
      <div
        className="page-db__scrim"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        {panel}
      </div>
    )
  }
  return panel
}
