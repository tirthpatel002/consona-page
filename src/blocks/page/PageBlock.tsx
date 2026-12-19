import { useEffect, useRef, useState } from 'react'
import { FileText } from 'lucide-react'
import type { PageListRegistry } from '../../editor/core'
import './page.css'

export interface PageBlockHost {
  readonly registry: PageListRegistry
  /** Makes a child page under `parentId` and returns its id, or null when it could not be made. */
  readonly createPage: (parentId: string | null) => Promise<string | null>
  readonly rename: (id: string, title: string) => Promise<boolean>
  readonly pageId: () => string
  readonly onOpen: (id: string) => void
}

/**
 * A page block is a subpage made in place: it holds the page's id and shows its title,
 * which can be typed into here. The body is never copied into the parent.
 */
export function PageBlock({
  host,
  pageId,
  editable,
  onPageId,
}: {
  readonly host: PageBlockHost
  readonly pageId: string
  readonly editable: boolean
  readonly onPageId: (id: string) => void
}) {
  const [title, setTitle] = useState<string | null>(pageId ? null : '')
  const [failed, setFailed] = useState(false)
  const creating = useRef(false)

  // Inserting the block is what makes the page: one page per block, never one per render.
  useEffect(() => {
    if (pageId || !editable || creating.current) return
    let cancelled = false
    creating.current = true
    void host.createPage(host.pageId()).then(
      (id) => {
        creating.current = false
        if (cancelled) return
        if (id) onPageId(id)
        else setFailed(true)
      },
      () => {
        creating.current = false
        if (!cancelled) setFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [host, pageId, editable, onPageId])

  useEffect(() => {
    if (!pageId) return
    let cancelled = false
    void host.registry.get(pageId).then(
      (record) => {
        if (!cancelled) setTitle(record?.title ?? '')
      },
      () => {
        if (!cancelled) setFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [host, pageId])

  const commit = (next: string) => {
    setTitle(next)
    if (!pageId) return
    void host.rename(pageId, next)
  }

  if (failed)
    return (
      <div className="page-subpage page-subpage--notice" role="status">
        This subpage could not be made.
      </div>
    )
  if (!pageId && !editable)
    return (
      <div className="page-subpage page-subpage--notice" role="status">
        Subpage unavailable.
      </div>
    )
  if (!pageId || title === null)
    return (
      <div className="page-subpage page-subpage--notice" role="status">
        Making a subpage…
      </div>
    )

  return (
    <div className="page-subpage">
      <span className="page-subpage__icon" aria-hidden="true">
        <FileText size={16} />
      </span>
      <input
        className="page-subpage__title"
        aria-label="Page title"
        value={title}
        placeholder="Untitled"
        readOnly={!editable}
        onChange={(event) => {
          if (editable) setTitle(event.currentTarget.value)
        }}
        onBlur={(event) => {
          if (editable) commit(event.currentTarget.value)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          commit(event.currentTarget.value)
          event.currentTarget.blur()
        }}
      />
      <button type="button" className="page-subpage__open" onClick={() => host.onOpen(pageId)}>
        Open
      </button>
    </div>
  )
}
