import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent } from 'react'
import { isSafeUrl } from '../../editor/core'
import { EditableText } from '../callout/EditableText'
import {
  getBreadcrumbHost,
  getBreadcrumbHostTick,
  resolveWorkspaceBreadcrumb,
  subscribeBreadcrumbHost,
  type BreadcrumbHost,
  type BreadcrumbPageNode,
} from './host'
import { joinLabels, splitLabels, type BreadcrumbItem } from './model'

export interface BreadcrumbViewProps {
  readonly items: readonly BreadcrumbItem[]
  /** Set when the trail can be edited in place; commits " / "-separated labels as one update. */
  readonly onEdit?: (next: readonly BreadcrumbItem[]) => boolean
  /** Optional workspace host override; when omitted, falls back to `setBreadcrumbHost(...)` if attached. */
  readonly host?: BreadcrumbHost | null
}

interface RenderCrumb {
  readonly key: string
  readonly label: string
  readonly href?: string
  readonly pageId?: string
}

/**
 * Workspace-aware nav trail: when a hierarchy host is attached and resolves an ancestor path,
 * automatically shows `Root › Parent › Current Page` with clickable ancestor navigation.
 * Standalone (no host or unknown page) falls back cleanly to manual inline-editable segments.
 */
export function Breadcrumb({ items, onEdit, host }: BreadcrumbViewProps) {
  const [editing, setEditing] = useState(false)
  const hostTick = useSyncExternalStore(subscribeBreadcrumbHost, getBreadcrumbHostTick)
  const effectiveHost = host !== undefined ? host : getBreadcrumbHost()
  const [resolved, setResolved] = useState<{
    readonly host: BreadcrumbHost
    readonly nodes: readonly BreadcrumbPageNode[] | null
  } | null>(null)
  const [subTick, setSubTick] = useState(0)

  useEffect(() => {
    if (!effectiveHost?.subscribe) return
    return effectiveHost.subscribe(() => setSubTick((n) => n + 1))
  }, [effectiveHost])

  useEffect(() => {
    if (!effectiveHost) return
    let cancelled = false
    void resolveWorkspaceBreadcrumb(effectiveHost).then((nodes) => {
      if (!cancelled) setResolved({ host: effectiveHost, nodes })
    })
    return () => {
      cancelled = true
    }
  }, [effectiveHost, hostTick, subTick])

  const workspaceNodes = effectiveHost && resolved?.host === effectiveHost ? resolved.nodes : null
  const liveActive = workspaceNodes !== null && workspaceNodes.length > 0
  if (!liveActive && onEdit && editing) {
    return (
      <nav className="page-edit-shell page-breadcrumb page-breadcrumb--editing" aria-label="Breadcrumb">
        <EditableText
          value={joinLabels(items)}
          label="Breadcrumb items"
          className="page-breadcrumb__field page-edit-field"
          autoFocus
          placeholder="Home / Section / Page"
          onFinish={() => setEditing(false)}
          onCommit={(next) => (next === joinLabels(items) ? true : onEdit(splitLabels(next, items)))}
        />
      </nav>
    )
  }

  const crumbs: readonly RenderCrumb[] = liveActive
    ? workspaceNodes.map((node) => ({ key: `page:${node.id}`, label: node.title, pageId: node.id }))
    : items.map((item, index) => ({ key: `${index}:${item.label}`, label: item.label, href: item.href }))

  return (
    <BreadcrumbTrail
      crumbs={crumbs}
      workspace={liveActive}
      onNavigate={effectiveHost?.onNavigate}
      onEditActivate={!liveActive && onEdit && !editing ? () => setEditing(true) : undefined}
    />
  )
}

function BreadcrumbTrail({
  crumbs,
  workspace,
  onNavigate,
  onEditActivate,
}: {
  readonly crumbs: readonly RenderCrumb[]
  readonly workspace: boolean
  readonly onNavigate?: (pageId: string) => void
  /** Clicking the trail (not a link) opens inline edit. */
  readonly onEditActivate?: () => void
}) {
  const activateEdit = (event: MouseEvent) => {
    if (!onEditActivate) return
    if (event.target instanceof Element && event.target.closest('.page-breadcrumb__link')) return
    onEditActivate()
  }
  // A trail that does not fit becomes "… › the page you are on": cutting every crumb down to a letter tells a
  // reader nothing. The natural width is measured with the whole trail drawn, so collapsing cannot feed back
  // into the measurement and flip the trail back and forth.
  const listRef = useRef<HTMLOListElement>(null)
  const naturalWidth = useRef(0)
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    const list = listRef.current
    if (!list || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const available = list.clientWidth
      if (available <= 0) return
      if (!collapsed) {
        naturalWidth.current = list.scrollWidth
        if (naturalWidth.current > available + 1) setCollapsed(true)
        return
      }
      if (naturalWidth.current > 0 && naturalWidth.current <= available + 1) setCollapsed(false)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [crumbs, collapsed])

  /** The breadcrumb is a press target, so it answers Enter and Space as well as a click. */
  const activateOnKey = (event: KeyboardEvent) => {
    if (!onEditActivate) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onEditActivate()
  }

  if (crumbs.length === 0) {
    // "Click to add" is an instruction to the person editing; a reader gets an empty trail, which draws nothing.
    if (!onEditActivate) return null
    return (
      <nav
        className={['page-breadcrumb', 'page-breadcrumb--empty', 'page-breadcrumb--interactive page-interactive-target']
          .filter(Boolean)
          .join(' ')}
        aria-label="Breadcrumb"
        onClick={() => onEditActivate()}
        role="button"
        tabIndex={0}
        onKeyDown={activateOnKey}
      >
        Click to add breadcrumb
      </nav>
    )
  }

  return (
    <nav
      className={[
        'page-breadcrumb',
        workspace && 'page-breadcrumb--workspace',
        onEditActivate && 'page-breadcrumb--interactive page-interactive-target',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label="Breadcrumb"
      onClick={onEditActivate ? activateEdit : undefined}
      role={onEditActivate ? 'button' : undefined}
      tabIndex={onEditActivate ? 0 : undefined}
      onKeyDown={activateOnKey}
    >
      <ol ref={listRef}>
        {collapsed ? (
          <li className="page-breadcrumb__more" aria-hidden="true">
            …
          </li>
        ) : null}
        {(collapsed ? crumbs.slice(-1) : crumbs).map((item, position) => {
          const index = collapsed ? crumbs.length - 1 : position
          const last = index === crumbs.length - 1
          return (
            <li key={item.key}>
              {index > 0 && (
                <span className="page-breadcrumb__separator" aria-hidden="true">
                  ›
                </span>
              )}
              {last ? (
                <span className="page-breadcrumb__label" aria-current="page">
                  {item.label}
                </span>
              ) : item.pageId && onNavigate ? (
                <button
                  type="button"
                  className="page-breadcrumb__link page-breadcrumb__nav"
                  data-page-id={item.pageId}
                  onClick={(event) => {
                    event.stopPropagation()
                    onNavigate(item.pageId as string)
                  }}
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  {item.label}
                </button>
              ) : !item.href || !isSafeUrl(item.href) ? (
                <span className="page-breadcrumb__label">{item.label}</span>
              ) : (
                <a
                  className="page-breadcrumb__link"
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  {item.label}
                </a>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
