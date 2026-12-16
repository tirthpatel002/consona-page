import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, BarChart3, Bug, CalendarDays, Check, Flame, Lightbulb, Pin, Rocket, Zap } from 'lucide-react'
import type { ReactNode } from 'react'

/** The emoji a row icon can be. A row icon is a signpost, so this is a short, common set rather than a library. */
export const ROW_EMOJI = [
  '\u{1F680}',
  '\u{1F4CC}',
  '\u2705',
  '\u{1F525}',
  '\u26A1',
  '\u{1F41B}',
  '\u{1F4CA}',
  '\u{1F4C5}',
  '\u{1F4A1}',
  '\u{1F6A7}',
  '\u2B50',
  '\u{1F3AF}',
  '\u2757',
  '\u{1F512}',
  '\u{1F9EA}',
  '\u{1F4DD}',
] as const

/** Named glyphs, offered alongside the emoji for anyone who prefers a line icon. */
export const ROW_GLYPHS = ['rocket', 'pin', 'check', 'flame', 'zap', 'bug', 'chart', 'calendar', 'lightbulb', 'alert'] as const

const GLYPH_NODES: Readonly<Record<string, typeof Rocket>> = {
  rocket: Rocket,
  pin: Pin,
  check: Check,
  flame: Flame,
  zap: Zap,
  bug: Bug,
  chart: BarChart3,
  calendar: CalendarDays,
  lightbulb: Lightbulb,
  alert: AlertTriangle,
}

/**
 * A row icon is stored as whatever it is: an emoji character, or the name of a named glyph. Anything else is
 * drawn as the text it is, so a host that stores its own character still shows it.
 */
export function rowIconNode(icon: string, size = 14): ReactNode {
  const Node = GLYPH_NODES[icon]
  return Node ? <Node size={size} aria-hidden="true" /> : <span className="page-db__emoji">{icon}</span>
}

/** The one picker, used by a card's menu and by the table's row actions. */
export function RowIconPicker({
  onPick,
  clearLabel = 'No icon',
}: {
  readonly onPick: (icon: string | null) => void
  readonly clearLabel?: string
}) {
  return (
    <span className="page-db__icon-picker">
      <span className="page-db__icon-grid">
        {ROW_EMOJI.map((icon) => (
          <button key={icon} type="button" role="menuitem" aria-label={`Row icon ${icon}`} onClick={() => onPick(icon)}>
            {icon}
          </button>
        ))}
      </span>
      <span className="page-db__icon-grid">
        {ROW_GLYPHS.map((icon) => (
          <button key={icon} type="button" role="menuitem" aria-label={`Row icon ${icon}`} onClick={() => onPick(icon)}>
            {rowIconNode(icon, 13)}
          </button>
        ))}
      </span>
      <button type="button" role="menuitem" className="page-db__icon-clear" onClick={() => onPick(null)}>
        {clearLabel}
      </button>
    </span>
  )
}

/** A row's icon with the picker behind it, for surfaces that have no menu of their own, such as a table cell. */
export function RowIconButton({
  icon,
  label,
  onPick,
}: {
  readonly icon: string | null | undefined
  readonly label: string
  readonly onPick: (icon: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const root = useRef<HTMLSpanElement | null>(null)
  const button = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return
    const down = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!root.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('mousedown', down)
    return () => {
      document.removeEventListener('mousedown', down)
    }
  }, [open])

  return (
    <span className="page-db__row-icon-wrap" ref={root}>
      <button
        type="button"
        className="page-db__icon-btn page-db__row-icon-btn"
        ref={button}
        data-empty={icon ? undefined : 'true'}
        aria-label={icon ? `Change icon for ${label}` : `Add an icon for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          // Fixed to the button's box: a table cell clips its overflow, so an absolutely placed popover is cut off.
          const box = button.current?.getBoundingClientRect()
          setAt(box ? { top: box.bottom + 4, left: box.left } : null)
          setOpen((was) => !was)
        }}
      >
        {icon ? rowIconNode(icon, 12) : '+'}
      </button>
      {open ? (
        <span
          className="page-db__icon-pop"
          role="menu"
          style={at ? { position: 'fixed', top: at.top, left: at.left } : undefined}
        >
          <RowIconPicker
            onPick={(next) => {
              setOpen(false)
              onPick(next)
            }}
          />
        </span>
      ) : null}
    </span>
  )
}
