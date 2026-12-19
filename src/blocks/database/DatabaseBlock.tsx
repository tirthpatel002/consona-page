import { useEffect, useRef, useState } from 'react'
import { DatabaseView } from '../../database/ui/DatabaseView'
import { useDatabaseHost } from '../../database/ui/host'

/**
 * How far the block may grow past the text column on each side to reach the page edges, keeping the same
 * left gutter. Zero when the column already fills the page, or when either width is not known yet.
 */
export function breakoutFor(parentWidth: number, columnWidth: number, gutter: number): number {
  if (!(parentWidth > 0) || !(columnWidth > 0)) return 0
  const room = parentWidth - gutter * 2 - (columnWidth - gutter * 2)
  return Math.max(0, Math.round((room / 2) * 10) / 10)
}

/** Makes sure the block's database exists (a fresh block names a database that is created on first view), then shows it. */
export function DatabaseBlock({
  databaseId,
  fullWidth = false,
  readOnly = false,
}: {
  readonly databaseId: string
  /** Run to the page's edges instead of sitting inside the text column. */
  readonly fullWidth?: boolean
  /** The page is being read, not edited. */
  readonly readOnly?: boolean
}) {
  const host = useDatabaseHost()
  const [ready, setReady] = useState(false)
  const shell = useRef<HTMLDivElement>(null)
  const [breakout, setBreakout] = useState(0)
  useEffect(() => {
    if (!host) return
    let alive = true
    void (async () => {
      if (!(await host.store.getDatabase(databaseId))) {
        try {
          await host.engine.createDatabase({ id: databaseId })
        } catch {
          // Another view of the same id created it first. Showing it is the right result.
        }
      }
      if (alive) setReady(true)
    })()
    return () => {
      alive = false
    }
  }, [host, databaseId])

  // The page keeps its text column for prose; a full width block grows into the space beside it.
  useEffect(() => {
    if (!fullWidth) {
      setBreakout(0)
      return
    }
    const column = shell.current?.closest('.page-document') as HTMLElement | null
    const page = column?.parentElement
    if (!column || !page) return
    const gutter = Number.parseFloat(getComputedStyle(column).paddingLeft) || 0
    const measure = () => setBreakout(breakoutFor(page.clientWidth, column.clientWidth, gutter))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(page)
    observer.observe(column)
    return () => observer.disconnect()
  }, [fullWidth, ready])

  if (!host) {
    return (
      <div className="page-block__shell page-db page-db--missing" role="note">
        Databases need a database host. See docs/DATABASE.md.
      </div>
    )
  }
  return (
    <div
      ref={shell}
      className={`page-block__shell page-db-block${fullWidth ? ' page-db-block--full' : ''}`}
      style={fullWidth && breakout > 0 ? { marginLeft: -breakout, marginRight: -breakout } : undefined}
    >
      {ready ? (
        <DatabaseView databaseId={databaseId} host={host} readOnly={readOnly} />
      ) : (
        <div className="page-db page-db--loading">Loading…</div>
      )}
    </div>
  )
}
