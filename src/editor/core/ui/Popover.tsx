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
  /** Close immediately when any container outside the popover scrolls. */
  readonly closeOnScroll?: boolean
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
  closeOnScroll = false,
  className,
  style,
  id,
  role = 'dialog',
}: PopoverProps) {
  const triggerRef = useRef<HTMLSpanElement>(null)
  const [anchorEl, setAnchorEl] = useState<Element | null>(null)
  const [openedAt, setOpenedAt] = useState<DOMRect | null>(null)
  const close = useCallback(() => {
    if (onClose) onClose()
    else onOpenChange?.(false)
  }, [onClose, onOpenChange])

  // A trigger's box is read live, so the panel tracks it; the rect taken at the press places the first
  // frame, before the trigger element is even reachable.
  // Memoized: placement compares getter anchors by identity, and a new one every render would loop.
  const getAnchor = useCallback(() => {
    if (typeof anchor === 'function') return anchor()
    if (anchor) return anchor
    const el = anchorEl?.isConnected ? anchorEl : (triggerRef.current?.firstElementChild ?? null)
    return el?.isConnected ? el.getBoundingClientRect() : openedAt
  }, [anchor, anchorEl, openedAt])
  const { ref, placement } = useFloatingPlacement<HTMLDivElement>(getAnchor, { align })
  const shown = trigger ? open === true : true

  const toggle = useCallback(
    (event?: { readonly currentTarget?: EventTarget | null }) => {
      const next = !(open === true)
      if (next) {
        const el = (event?.currentTarget as Element | undefined) ?? null
        setAnchorEl(el)
        setOpenedAt(el?.getBoundingClientRect() ?? null)
      }
      onOpenChange?.(next)
    },
    [open, onOpenChange],
  )

  useEffect(() => {
    if (!shown) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const onPress = (event: Event) => {
      const target = event.target as Element | null
      // A panel opened from inside this one is a sibling at the document level, not an outside press.
      if (target?.closest?.('.page-popover')) return
      if (triggerRef.current?.contains(target as Node)) return
      if (ref.current && !ref.current.contains(target as Node)) close()
    }
    const onScroll = (event: Event) => {
      const target = event.target
      if (target instanceof Node && ref.current?.contains(target)) return
      if (closeOnScroll) {
        close()
        return
      }
      const rect = getAnchor()
      if (
        !rect ||
        rect.bottom <= 0 ||
        rect.top >= window.innerHeight ||
        rect.right <= 0 ||
        rect.left >= window.innerWidth
      ) {
        close()
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPress, true)
    document.addEventListener('mousedown', onPress, true)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPress, true)
      document.removeEventListener('mousedown', onPress, true)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [shown, close, closeOnScroll, getAnchor, ref])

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
          toggle,
        })}
      </span>
      {createPortal(panel, document.body)}
    </>
  )
}
