import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  parseWidgets,
  widgetHeight,
  widgetsToJson,
  WIDGET_HEIGHTS,
  type Widget,
  type WidgetHeight,
} from './dashboardModel'
import { nestedDatabaseView, useDatabaseHost } from './host'
import type { DatabaseSummary } from '../types'
import type { ViewBodyProps } from './views'
import { Select } from './select'

/** How deep dashboards can nest. A dashboard inside a dashboard shows a note instead of recursing. */
const DashboardDepth = createContext(0)

const newWidgetId = (): string => `w${Math.random().toString(36).slice(2, 10)}`

/**
 * Dashboard view: widgets, each a database view (chart, board, table, ...) from any database, at a chosen row
 * height. Widgets update when a row changes because each one subscribes to the store. Edit mode adds, removes,
 * retargets and resizes widgets.
 */
/**
 * A widget body with a fixed height. When its content is taller than the widget it says so:
 * a fade at the bottom and a thin scrollbar, so a cut card reads as scrollable, not broken.
 */
function ScrollBody({ children }: { readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const check = () => setScrolls(el.scrollHeight > el.clientHeight + 1)
    check()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [children])
  return (
    <div ref={ref} className="page-db__dash-body" data-scrolls={scrolls || undefined}>
      {/* The fade lives on an inner wrapper so it never masks the scrollbar itself. */}
      <div className="page-db__dash-mask">{children}</div>
    </div>
  )
}

export function DashboardView(props: ViewBodyProps) {
  const { view, locked } = props
  const depth = useContext(DashboardDepth)
  const host = useDatabaseHost()
  const widgets = parseWidgets(view.options['widgets'])
  const [editing, setEditing] = useState(false)
  const [databases, setDatabases] = useState<readonly DatabaseSummary[]>([])
  useEffect(() => {
    if (!host) return
    let live = true
    void host.store.listDatabases().then((list) => {
      if (live) setDatabases(list)
    })
    return () => {
      live = false
    }
  }, [host])

  if (depth > 0) return <p className="page-db__muted">Dashboards can't be nested.</p>
  if (!host) return <p className="page-db__muted">No database host is set up.</p>
  const Nested = nestedDatabaseView.current
  if (!Nested) return <p className="page-db__muted">Database view is not ready.</p>

  const save = (next: readonly Widget[]) => {
    props.onViewOptions?.({ ...view.options, widgets: widgetsToJson(next) })
  }
  const patch = (id: string, changes: Partial<Widget>) => {
    save(widgets.map((w) => (w.id === id ? { ...w, ...changes } : w)))
  }
  const titleOf = (id: string) => databases.find((d) => d.id === id)?.id ?? id

  return (
    <div className="page-db__dash">
      <div className="page-db__cal-head">
        {locked ? null : (
          <button type="button" className="page-db__link-btn" onClick={() => setEditing(!editing)}>
            {editing ? 'Done editing' : 'Edit dashboard'}
          </button>
        )}
        {editing ? <span className="page-db__muted">Pick a database per widget; switch its view inside.</span> : null}
      </div>
      <div className="page-db__dash-grid">
        {widgets.map((w) => (
          <section key={w.id} className="page-db__dash-widget" style={{ height: widgetHeight(w) }}>
            {editing ? (
              <div className="page-db__dash-tools">
                <Select
                  aria-label={`Widget database for ${titleOf(w.databaseId)}`}
                  value={w.databaseId}
                  onChange={(e) => patch(w.id, { databaseId: e.currentTarget.value, viewId: undefined })}
                >
                  {databases.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.id}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label={`Widget height for ${titleOf(w.databaseId)}`}
                  value={w.height ?? 'medium'}
                  onChange={(e) => patch(w.id, { height: e.currentTarget.value as WidgetHeight })}
                >
                  {(Object.keys(WIDGET_HEIGHTS) as readonly WidgetHeight[]).map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  className="page-db__link-btn"
                  aria-label={`Remove widget for ${titleOf(w.databaseId)}`}
                  onClick={() => save(widgets.filter((x) => x.id !== w.id))}
                >
                  Remove
                </button>
              </div>
            ) : null}
            <ScrollBody>
              <DashboardDepth.Provider value={depth + 1}>
                <Nested
                  databaseId={w.databaseId}
                  host={host}
                  chrome="widget"
                  readOnly={locked}
                  {...(w.viewId !== undefined ? { initialViewId: w.viewId ?? undefined } : {})}
                  onViewChange={(viewId) => patch(w.id, { viewId })}
                />
              </DashboardDepth.Provider>
            </ScrollBody>
          </section>
        ))}
      </div>
      {editing && databases.length > 0 ? (
        <Select
          aria-label="Add a widget"
          value=""
          onChange={(e) => {
            const databaseId = e.currentTarget.value
            if (databaseId === '') return
            save([...widgets, { id: newWidgetId(), databaseId }])
          }}
        >
          <option value="">Add a widget…</option>
          {databases.map((d) => (
            <option key={d.id} value={d.id}>
              {d.id}
            </option>
          ))}
        </Select>
      ) : null}
      {/* An empty dashboard is the builder's problem, not the reader's: it says nothing to a reader. */}
      {widgets.length === 0 && !editing && !locked ? (
        <p className="page-db__muted">No widgets yet. Edit the dashboard to add one.</p>
      ) : null}
    </div>
  )
}
