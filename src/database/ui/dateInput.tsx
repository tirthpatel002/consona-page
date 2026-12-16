import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { parseTypedDate } from './dateParse'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

const pad = (n: number) => String(n).padStart(2, '0')

/** Split a stored value into its date and time parts; '' when empty or malformed. */
function parts(value: string): { date: string; time: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(value)
  if (!m) return { date: '', time: '' }
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] ?? '' }
}

function todayIso(): string {
  const n = new Date()
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`
}

function label(value: string, withTime: boolean): string {
  const { date, time } = parts(value)
  if (!date) return ''
  const [y, mo, d] = date.split('-').map(Number)
  const base = `${MONTHS[mo - 1].slice(0, 3)} ${d}, ${y}`
  return withTime && time ? `${base} ${time}` : base
}

export interface DateInputProps {
  readonly value: string
  /** Called with 'YYYY-MM-DD' (plus 'THH:mm' when withTime), or '' when cleared. */
  readonly onChange: (value: string) => void
  readonly withTime?: boolean
  readonly disabled?: boolean
  readonly placeholder?: string
  readonly 'aria-label'?: string
  readonly className?: string
  /** A range toggle shown in the calendar footer, where it has room to say what it does. */
  readonly rangeAction?: { readonly label: string; readonly onClick: () => void }
}

/**
 * A styled date field: a quiet trigger opens a floating month grid with
 * Today and Clear, so no native date control ever shows. Portaled so it
 * never clips inside a panel or cell.
 */
export function DateInput({ value, onChange, withTime, disabled, placeholder, className, rangeAction, ...rest }: DateInputProps) {
  const [open, setOpen] = useState(false)
  const parsed = parts(value)
  const base = parsed.date || todayIso()
  const [year, setYear] = useState(() => Number(base.slice(0, 4)))
  const [month, setMonth] = useState(() => Number(base.slice(5, 7)) - 1)
  const [box, setBox] = useState<{ left: number; top: number } | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const gridId = useId()

  const openCard = () => {
    const r = trigger.current?.getBoundingClientRect()
    if (!r) return
    const shown = parts(value).date || todayIso()
    setYear(Number(shown.slice(0, 4)))
    setMonth(Number(shown.slice(5, 7)) - 1)
    const height = withTime ? 320 : 288
    const below = window.innerHeight - r.bottom
    setBox({
      left: Math.max(8, Math.min(r.left, window.innerWidth - 252)),
      top: Math.max(
        8,
        Math.min(below < height && r.top > below ? r.top - height - 4 : r.bottom + 4, window.innerHeight - height - 8),
      ),
    })
    setOpen(true)
  }
  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }
  const emitDate = (iso: string) => {
    onChange(withTime ? `${iso}T${parsed.time || '09:00'}` : iso)
    if (!withTime) close(true)
  }
  const shift = (by: number) => {
    const m = month + by
    setMonth(((m % 12) + 12) % 12)
    setYear(year + Math.floor(m / 12))
  }

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (trigger.current?.contains(t) || card.current?.contains(t)) return
      setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      e.preventDefault()
      close(true)
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  // Monday-first grid: blanks before the 1st, then the days of the month.
  const first = new Date(year, month, 1)
  const lead = (first.getDay() + 6) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  const today = todayIso()

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? gridId : undefined}
        aria-label={rest['aria-label']}
        disabled={disabled}
        className={`page-db__dateinput${className ? ` ${className}` : ''}`}
        onClick={() => {
          if (open) close(false)
          else openCard()
        }}
      >
        {label(value, Boolean(withTime)) || <span className="page-db__sel-empty">{placeholder ?? 'Pick a date'}</span>}
      </button>
      {open && box
        ? createPortal(
            <div
              ref={card}
              id={gridId}
              role="dialog"
              aria-label={rest['aria-label']}
              className="page-db__pop-card page-db__datepop"
              style={{ position: 'fixed', left: box.left, top: box.top }}
            >
              <input
                className="page-db__input page-db__datepop-type"
                aria-label="Type a date"
                placeholder="Type a date"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  const typed = parseTypedDate(e.currentTarget.value, today)
                  if (!typed) {
                    e.currentTarget.setAttribute('aria-invalid', 'true')
                    return
                  }
                  e.currentTarget.removeAttribute('aria-invalid')
                  emitDate(typed)
                }}
              />
              <div className="page-db__datepop-head">
                <button type="button" aria-label="Previous month" onClick={() => shift(-1)}>
                  ‹
                </button>
                <span className="page-db__datepop-title">{`${MONTHS[month]} ${year}`}</span>
                <button type="button" aria-label="Next month" onClick={() => shift(1)}>
                  ›
                </button>
              </div>
              <div className="page-db__datepop-grid" role="grid">
                {WEEKDAYS.map((w) => (
                  <span key={w} className="page-db__datepop-wd">
                    {w}
                  </span>
                ))}
                {cells.map((d, i) => {
                  if (d === null) return <span key={`x${i}`} />
                  const iso = `${year}-${pad(month + 1)}-${pad(d)}`
                  return (
                    <button
                      key={iso}
                      type="button"
                      className="page-db__datepop-day"
                      data-selected={iso === parsed.date || undefined}
                      data-today={iso === today || undefined}
                      aria-label={iso}
                      onClick={() => emitDate(iso)}
                    >
                      {d}
                    </button>
                  )
                })}
              </div>
              {withTime ? (
                <input
                  type="time"
                  className="page-db__input page-db__datepop-time"
                  aria-label="Time"
                  value={parsed.time}
                  onChange={(e) => {
                    if (parsed.date && e.currentTarget.value) onChange(`${parsed.date}T${e.currentTarget.value}`)
                  }}
                />
              ) : null}
              <div className="page-db__datepop-foot">
                {rangeAction ? (
                  <button
                    type="button"
                    className="page-db__link-btn"
                    onClick={() => {
                      rangeAction.onClick()
                      setOpen(false)
                    }}
                  >
                    {rangeAction.label}
                  </button>
                ) : null}
                <button type="button" className="page-db__link-btn" onClick={() => emitDate(today)}>
                  Today
                </button>
                <button
                  type="button"
                  className="page-db__link-btn"
                  onClick={() => {
                    onChange('')
                    close(true)
                  }}
                >
                  Clear
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
