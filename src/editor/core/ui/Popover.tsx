import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useFloatingPlacement } from './placement'

export interface PopoverProps {
  /**
   * Viewport rectangle to anchor under, or a getter that re-reads a live one (a trigger's rect) so the
   * panel keeps its place while the page scrolls under it.
   */
  readonly anchor: DOMRect | null | (() => DOMRect | null)
  readonly onClose: () => void
  readonly label: string
  /** Extra classes for the panel itself, for a menu that has its own look. */
  readonly className?: string
  /** Panel styles that placement does not set, such as a minimum width. */
  readonly style?: CSSProperties
  /** Panel id, for a trigger that points at the panel with `aria-controls`. */
  readonly id?: string
  /** Panel role: a dialog by default, `menu` for a list of actions. */
  readonly role?: string
  readonly children: ReactNode
}

/**
 * Floating panel anchored to a rectangle. Uses the shared space-aware placement: it keeps its default side
 * while it fits, flips only when it must, and shrinks (scrolling) rather than leaving the viewport;
 * closes on Escape or an outside press.
 */
export function Popover({ anchor, onClose, label, className, style, id, role = 'dialog', children }: PopoverProps) {
  const { ref, placement } = useFloatingPlacement<HTMLDivElement>(anchor)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const onPress = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPress, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPress, true)
    }
  }, [onClose, ref])

  return createPortal(
    <div
      ref={ref}
      id={id}
      className={className ? `page-popover ${className}` : 'page-popover'}
      role={role}
      aria-label={label}
      style={{
        ...style,
        left: placement?.left ?? 0,
        top: placement?.top ?? 0,
        maxHeight: placement?.maxHeight,
        visibility: placement ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    document.body,
  )
}
