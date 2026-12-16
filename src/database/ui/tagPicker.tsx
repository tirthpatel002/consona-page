import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Color, Property, SelectOption } from '../types'

const TAG_COLORS: readonly Color[] = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'red', 'brown', 'gray']

const newOptionId = () => `opt${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

interface Group {
  readonly name: string
  readonly options: readonly SelectOption[]
}

/**
 * Picks tags from a floating card: colored pills, a search box that also creates ("Create Urgent"), and for
 * status properties the options under their group names. Single mode sets one value; multi mode toggles.
 */
export function TagPicker({
  property,
  options,
  groups,
  selected,
  multi,
  onChange,
  onCreateOption,
}: {
  readonly property: Property
  readonly options: readonly SelectOption[]
  readonly groups?: readonly { readonly name: string; readonly optionIds: readonly string[] }[]
  readonly selected: readonly string[]
  readonly multi: boolean
  readonly onChange: (next: string[]) => void
  /** Creates an option (the full new option list and the new selection). Without it, tags can only be picked. */
  readonly onCreateOption?: (options: readonly SelectOption[], next: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const q = query.trim()
  const matches = options.filter((o) => o.name.toLowerCase().includes(q.toLowerCase()))
  const exact = options.some((o) => o.name.toLowerCase() === q.toLowerCase())
  const canCreate = q !== '' && !exact && onCreateOption !== undefined && q.length <= 100
  const shownGroups: readonly Group[] = groups
    ? groups
        .map((g) => ({ name: g.name, options: matches.filter((o) => g.optionIds.includes(o.id)) }))
        .filter((g) => g.options.length > 0)
    : [{ name: '', options: matches }]
  const close = () => {
    setOpen(false)
    setQuery('')
  }
  const pick = (id: string) => {
    if (multi) onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
    else {
      onChange([id])
      close()
    }
  }
  const create = () => {
    if (!canCreate || !onCreateOption) return
    const name = q.replace(/,/g, ' ')
    const id = newOptionId()
    const color = TAG_COLORS[options.length % TAG_COLORS.length] ?? 'default'
    onCreateOption([...options, { id, name, color }], multi ? [...selected, id] : [id])
    close()
  }
  const current = options.find((o) => o.id === selected[0])
  const root = useRef<HTMLSpanElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ left: number; top: number } | null>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (root.current?.contains(t) || card.current?.contains(t)) return
      close()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const toggle = () => {
    if (open) return close()
    const r = root.current?.getBoundingClientRect()
    if (r) setBox({ left: Math.max(8, Math.min(r.left, window.innerWidth - 248)), top: r.bottom + 4 })
    setOpen(true)
  }
  return (
    <span className="page-db__tagpicker" ref={root}>
      {multi ? (
        <button type="button" className="page-db__tag-add" aria-label={`Add to ${property.name}`} onClick={toggle}>
          +
        </button>
      ) : (
        <button type="button" className="page-db__tag-trigger" aria-label={property.name} onClick={toggle}>
          {current ? (
            <span className={`page-db__chip page-db__chip--${current.color}`}>
              <span className="page-db__chip-text">{current.name}</span>
            </span>
          ) : (
            <span className="page-db__tag-empty">Empty</span>
          )}
        </button>
      )}
      {open && box
        ? createPortal(
            <div
              ref={card}
              className="page-db__pop-card page-db__tagpop"
              role="dialog"
              aria-label={`${property.name} options`}
              style={{ position: 'fixed', left: box.left, top: box.top, zIndex: 60 }}
            >
              <input
                className="page-db__tagpop-search"
                aria-label={`Add ${property.name} tag`}
                placeholder={onCreateOption ? 'Search or create…' : 'Search…'}
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.currentTarget.value)
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  const exactOption = options.find((o) => o.name.toLowerCase() === q.toLowerCase())
                  const first = exactOption ?? matches[0]
                  if (first && !canCreate) pick(first.id)
                  else if (canCreate) create()
                }}
              />
              <div role="listbox" aria-label={`${property.name} choices`} className="page-db__tagpop-list">
                {shownGroups.map((g) => (
                  <div key={g.name}>
                    {g.name ? <div className="page-db__tagpop-group">{g.name}</div> : null}
                    {g.options.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        role="option"
                        aria-selected={selected.includes(o.id)}
                        data-option-id={o.id}
                        className="page-db__tagpop-item"
                        onClick={() => {
                          pick(o.id)
                        }}
                      >
                        <span className={`page-db__chip page-db__chip--${o.color}`}>
                          <span className="page-db__chip-text">{o.name}</span>
                        </span>
                        {selected.includes(o.id) ? <span aria-hidden="true">✓</span> : null}
                      </button>
                    ))}
                  </div>
                ))}
                {matches.length === 0 && !canCreate ? (
                  <div className="page-db__muted page-db__tagpop-none">No matches</div>
                ) : null}
                {canCreate ? (
                  <button type="button" className="page-db__tagpop-item page-db__tagpop-create" onClick={create}>
                    Create <span className="page-db__chip page-db__chip--default">{q}</span>
                  </button>
                ) : null}
                {!multi && selected.length > 0 ? (
                  <button
                    type="button"
                    className="page-db__tagpop-item page-db__tagpop-clear"
                    onClick={() => {
                      onChange([])
                      close()
                    }}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </span>
  )
}
