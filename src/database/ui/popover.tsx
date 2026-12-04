import { useEffect, useRef, type ReactNode } from 'react'

export interface PopoverProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  /** Accessible name for the floating card. */
  readonly label: string
  readonly trigger: (props: { open: boolean; toggle: () => void }) => ReactNode
  readonly children: ReactNode
  readonly align?: 'start' | 'end'
  readonly className?: string
}

/**
 * A card that floats under its trigger. Closes on outside click and Escape (focus returns to the trigger),
 * so every menu behaves the same way and nothing pushes the page down.
 */
export function Popover({ open, onOpenChange, label, trigger, children, align = 'start', className }: PopoverProps) {
  const root = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      const t = event.target as HTMLElement
      // Portaled floating cards (select options, tag picker) live outside this root but belong to it.
      if (t.closest?.('.page-db__sel-card, .page-db__tagpop')) return
      if (root.current && !root.current.contains(t)) onOpenChange(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onOpenChange(false)
      root.current?.querySelector<HTMLElement>('[data-pop-trigger] button, [data-pop-trigger]')?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onOpenChange])
  return (
    <span className="page-db__pop" ref={root}>
      <span data-pop-trigger style={{ display: 'contents' }}>
        {trigger({
          open,
          toggle: () => {
            onOpenChange(!open)
          },
        })}
      </span>
      {open ? (
        <div
          className={`page-db__pop-card page-db__pop-card--${align}${className ? ` ${className}` : ''}`}
          role="dialog"
          aria-label={label}
        >
          {children}
        </div>
      ) : null}
    </span>
  )
}
