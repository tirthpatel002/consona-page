import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useFloatingPlacement } from './placement'

export interface PopoverProps {
  /** Accessible name for the panel. */
  readonly label: string
  readonly children: ReactNode
  /**
   * Viewport rectangle to anchor under, or a getter that re-reads a live one (a trigger's rect) so the
   * panel keeps its place while the page scrolls under it. Omit it when `trigger` is given.
   */
  readonly anchor?: DOMRect | null | (() => DOMRect | null)
  /** Called on Escape and on a press outside the panel. Omit it when `trigger` is given. */
  readonly onClose?: () => void
  /**
   * The trigger and the panel together: the popover anchors to the trigger's own box, so a caller never
   * measures it, and the trigger keeps the open state in one place. The caller owns `open`.
   */
  readonly trigger?: (props: {
    readonly open: boolean
    /** Pass it straight to `onClick`: the press carries the trigger element the panel anchors to. */
    readonly toggle: (event?: { readonly currentTarget?: EventTarget | null }) => void
  }) => ReactNode
  readonly open?: boolean
  readonly onOpenChange?: (open: boolean) => void
  /** Panel alignment against the anchor: its left edge (default) or its right edge. */
  readonly align?: 'start' | 'end'
  /** Extra classes for the panel itself, for a menu that has its own look. */
  readonly className?: string
  /** Panel styles that placement does not set, such as a minimum width. */
  readonly style?: CSSProperties
  /** Panel id, for a trigger that points at the panel with `aria-controls`. */
  readonly id?: string
  /** Panel role: a dialog by default, `menu` for a list of actions. */
  readonly role?: string
}

/**
 * The one floating panel: a menu, a picker or a card renders here and never inside the block or cell that
 * opened it, so no `overflow`, `transform` or stacking context in between can clip it. Placement keeps the
 * preferred side while the panel fits, flips when it must, shifts to stay inside the viewport, caps its own
 * height and follows its anchor through scroll and resize. Escape and a press outside close it.
 */
export function Popover({
  label,
  children,
  anchor,
  onClose,
  trigger,
  open,
  onOpenChange,
  align = 'start',
  className,
  style,
  id,
  role = 'dialog',
}: PopoverProps) {
  const triggerRef = useRef<HTMLSpanElement>(null)
  const anchorEl = useRef<Element | null>(null)
  const [openedAt, setOpenedAt] = useState<DOMRect | null>(null)
  const close = () => {
    if (onClose) onClose()
    else onOpenChange?.(false)
  }
  // A trigger's box is read live, so the panel tracks it; the rect taken at the press places the first
  // frame, before the trigger element is even reachable.
  // Memoized: placement compares getter anchors by identity, and a new one every render would loop.
  const getAnchor = useCallback(() => {
    if (typeof anchor === 'function') return anchor()
    if (anchor) return anchor
    const el = anchorEl.current
    return el?.isConnected ? el.getBoundingClientRect() : openedAt
  }, [anchor, openedAt])
  const { ref, placement } = useFloatingPlacement<HTMLDivElement>(getAnchor, { align })
  const shown = trigger ? open === true : true

  useEffect(() => {
    if (!shown) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const onPress = (event: PointerEvent) => {
      const target = event.target as Element | null
      // A panel opened from inside this one is a sibling at the document level, not an outside press.
      if (target?.closest?.('.page-popover')) return
      if (triggerRef.current?.contains(target as Node)) return
      if (ref.current && !ref.current.contains(target as Node)) close()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPress, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPress, true)
    }
  })

  const panel = shown ? (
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
    </div>
  ) : null

  if (!trigger) return createPortal(panel, document.body)

  return (
    <>
      <span ref={triggerRef} style={{ display: 'contents' }}>
        {trigger({
          open: open === true,
          toggle: (event) => {
            const next = !(open === true)
            if (next) {
              const el = (event?.currentTarget as Element | undefined) ?? triggerRef.current?.firstElementChild ?? null
              anchorEl.current = el
              setOpenedAt(el?.getBoundingClientRect() ?? null)
            }
            onOpenChange?.(next)
          },
        })}
      </span>
      {createPortal(panel, document.body)}
    </>
  )
}
