import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'

interface Choice {
  readonly value: string
  readonly label: string
  readonly disabled: boolean
}

/** Reads <option> children (also through fragments and arrays) into plain choices. */
function choicesOf(children: ReactNode): Choice[] {
  const out: Choice[] = []
  const walk = (nodes: ReactNode) => {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return
      const el = child as ReactElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>
      if (el.type === Fragment) return walk(el.props.children)
      if (el.type !== 'option') return
      const label = Children.toArray(el.props.children)
        .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
        .join('')
      const value = el.props.value === undefined ? label : String(el.props.value)
      out.push({ value, label, disabled: el.props.disabled === true })
    })
  }
  walk(children)
  return out
}

export interface SelectProps {
  readonly value: string
  /** Called with the same shape native handlers read: `e.currentTarget.value`. */
  readonly onChange: (event: { readonly currentTarget: { readonly value: string } }) => void
  readonly children: ReactNode
  readonly disabled?: boolean
  readonly className?: string
  readonly title?: string
  readonly 'aria-label'?: string
  /** Show a search box. Defaults to on when there are more than 8 options. */
  readonly searchable?: boolean
}

/**
 * A styled drop-in for <select>: a soft trigger that opens a floating, portaled list. Options are written as
 * <option> children. Keyboard: Enter, Space or Arrow keys open; arrows move; Enter picks; Escape closes;
 * typing filters when there is a search box.
 */
export function Select({ value, onChange, children, disabled, className, title, searchable, ...rest }: SelectProps) {
  const choices = useMemo(() => choicesOf(children), [children])
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const listId = useId()
  const showSearch = searchable ?? choices.length > 8
  const q = query.trim().toLowerCase()
  const shown = q ? choices.filter((c) => c.label.toLowerCase().includes(q)) : choices
  const current = choices.find((c) => c.value === value)

  const close = (refocus: boolean) => {
    setOpen(false)
    setQuery('')
    if (refocus) trigger.current?.focus()
  }
  const openMenu = () => {
    const r = trigger.current?.getBoundingClientRect()
    if (!r) return
    const width = Math.max(r.width, 180)
    const below = window.innerHeight - r.bottom
    setBox({
      left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
      top: below < 260 && r.top > below ? Math.max(8, r.top - Math.min(280, shown.length * 32 + 16) - 4) : r.bottom + 4,
      width,
    })
    setActive(
      Math.max(
        0,
        choices.findIndex((c) => c.value === value),
      ),
    )
    setOpen(true)
  }
  const pick = (c: Choice | undefined) => {
    if (!c || c.disabled) return
    close(true)
    if (c.value !== value) onChange({ currentTarget: { value: c.value } })
  }

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (trigger.current?.contains(t) || card.current?.contains(t)) return
      setOpen(false)
      setQuery('')
    }
    document.addEventListener('mousedown', down)
    return () => {
      document.removeEventListener('mousedown', down)
    }
  }, [open])
  useEffect(() => {
    if (open)
      card.current
        ?.querySelector<HTMLElement>('[data-active="true"]')
        ?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active])

  const onKeys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      close(true)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(shown.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(0, i - 1))
    } else if (e.key === 'Home') {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setActive(shown.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pick(shown[active])
    } else if (e.key === 'Tab') {
      close(false)
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={rest['aria-label']}
        title={title}
        disabled={disabled}
        data-value={value}
        className={`page-db__sel${className ? ` ${className}` : ''}`}
        onClick={() => {
          if (open) close(false)
          else openMenu()
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            openMenu()
          } else if (open) onKeys(e)
        }}
      >
        <span className="page-db__sel-label">
          {current?.label || <span className="page-db__sel-empty">Select…</span>}
        </span>
        <svg className="page-db__sel-chev" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      {open && box
        ? createPortal(
            <div
              ref={card}
              className="page-db__pop-card page-db__sel-card"
              style={{ position: 'fixed', left: box.left, top: box.top, minWidth: box.width, zIndex: 60 }}
            >
              {showSearch ? (
                <input
                  className="page-db__tagpop-search"
                  aria-label="Search options"
                  placeholder="Search…"
                  autoFocus
                  value={query}
                  onChange={(e) => {
                    setQuery(e.currentTarget.value)
                    setActive(0)
                  }}
                  onKeyDown={onKeys}
                />
              ) : null}
              <div
                id={listId}
                role="listbox"
                aria-label={rest['aria-label']}
                className="page-db__sel-list"
                tabIndex={showSearch ? -1 : 0}
                ref={(el) => {
                  if (el && !showSearch && document.activeElement !== el && !el.contains(document.activeElement))
                    el.focus()
                }}
                onKeyDown={showSearch ? undefined : onKeys}
              >
                {shown.length === 0 ? <div className="page-db__muted page-db__tagpop-none">No matches</div> : null}
                {shown.map((c, i) => (
                  <button
                    key={c.value}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={c.value === value}
                    data-active={i === active}
                    data-value={c.value}
                    disabled={c.disabled}
                    className={`page-db__sel-item${i === active ? ' is-active' : ''}`}
                    onMouseEnter={() => {
                      setActive(i)
                    }}
                    onClick={() => {
                      pick(c)
                    }}
                  >
                    <span>{c.label || '—'}</span>
                    {c.value === value ? <span aria-hidden="true">✓</span> : null}
                  </button>
                ))}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
