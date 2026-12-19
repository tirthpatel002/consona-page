import { Search } from 'lucide-react'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { calculate, matchesFilter } from '../query'
import type { Calculation, FilterNode, Property } from '../types'
import {
  parseWidgets,
  widgetHeight,
  widgetsToJson,
  WIDGET_HEIGHTS,
  WIDGET_SPANS,
  type Widget,
  type WidgetHeight,
  type WidgetSpan,
} from './dashboardModel'
import { nestedDatabaseView, useDatabase, useDatabaseHost, type DatabaseHost } from './host'
import { formatNumber, searchRows } from './model'
import type { ViewBodyProps } from './views'
import { Select } from './select'

/** How deep dashboards can nest. A dashboard inside a dashboard shows a note instead of recursing. */
const DashboardDepth = createContext(0)

const newWidgetId = (): string => `w${Math.random().toString(36).slice(2, 10)}`

function ScrollBody({ children }: { readonly children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement | null>(null)
  const innerRef = useRef<HTMLDivElement | null>(null)
  const [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const outer = outerRef.current
    const inner = innerRef.current
    if (!outer || !inner) return
    const check = () => setScrolls(outer.scrollHeight > outer.clientHeight + 1)
    check()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(check)
    observer.observe(outer)
    observer.observe(inner)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={outerRef} className="page-db__dash-body" data-scrolls={scrolls || undefined}>
      <div ref={innerRef} className="page-db__dash-mask">
        {children}
      </div>
    </div>
  )
}

function KpiWidgetCard({
  host,
  widget,
  externalSearch,
  externalFilter,
  now,
}: {
  readonly host: DatabaseHost
  readonly widget: Widget
  readonly externalSearch: string
  readonly externalFilter: FilterNode | null
  readonly now: number
}) {
  const { state } = useDatabase(host, widget.databaseId)
  if (state.status !== 'ready') return <div className="page-db__muted">Loading metric…</div>
  const schema = state.computed.schema
  let rows = searchRows(schema, state.computed.rows, externalSearch)
  if (externalFilter) {
    try {
      rows = rows.filter((r) => matchesFilter(schema, externalFilter, r, { now }))
    } catch {
      // Incompatible filter property on another database — leave rows unfiltered.
    }
  }
  const fn: Calculation = widget.metricFn ?? 'count'
  const prop = widget.metricProperty
    ? schema.properties.find((p) => p.id === widget.metricProperty)
    : schema.properties.find((p) => p.type === 'number')
  const val = fn === 'count' || !prop ? rows.length : calculate(prop, rows, fn)
  const shown =
    typeof val === 'number'
      ? prop && fn !== 'count'
        ? formatNumber(val, prop)
        : String(Math.round(val * 100) / 100)
      : String(val ?? 0)
  const label = widget.metricLabel ?? widget.title ?? (prop && fn !== 'count' ? `${fn} of ${prop.name}` : 'Total rows')
  return (
    <div className="page-db__dash-kpi" aria-label={label}>
      <div className="page-db__dash-kpi-val">{shown}</div>
      <div className="page-db__dash-kpi-label page-db__muted">{label}</div>
    </div>
  )
}

interface DatabaseOption {
  readonly id: string
  readonly title: string
  readonly properties: readonly Property[]
}

const KPI_FNS: readonly Calculation[] = ['count', 'sum', 'average', 'median', 'min', 'max']

/**
 * Dashboard view: widgets (database views, KPI metrics, text/heading blocks), column spans (third/half/full),
 * reordering, custom titles, and a shared dashboard filter bar propagated to compatible widgets.
 */
export function DashboardView(props: ViewBodyProps) {
  const { view, schema, locked } = props
  const depth = useContext(DashboardDepth)
  const host = useDatabaseHost()
  const widgets = parseWidgets(view.options['widgets'])
  const [editing, setEditing] = useState(false)
  const [dashSearch, setDashSearch] = useState('')
  const [dashStatus, setDashStatus] = useState('')
  const [dashOwner, setDashOwner] = useState('')
  const [databases, setDatabases] = useState<readonly DatabaseOption[]>([])
  useEffect(() => {
    if (!host) return
    let live = true
    void host.store.listDatabases().then(async (list) => {
      const named = await Promise.all(
        list.map(async (d): Promise<DatabaseOption> => {
          const full = await host.store.getDatabase(d.id)
          const title = full?.schema.title?.trim()
          return { id: d.id, title: title || d.id, properties: full?.schema.properties ?? [] }
        }),
      )
      if (live) setDatabases(named)
    })
    return () => {
      live = false
    }
  }, [host])

  const statusProp = schema.properties.find((p) => p.type === 'status' || p.type === 'select')
  const ownerProp = schema.properties.find((p) => p.type === 'person')

  const sharedFilter = useMemo<FilterNode | null>(() => {
    const conds: FilterNode[] = []
    if (dashStatus && statusProp) conds.push({ property: statusProp.id, op: 'equals', value: dashStatus })
    if (dashOwner && ownerProp) conds.push({ property: ownerProp.id, op: 'contains', value: dashOwner })
    if (conds.length === 0) return null
    return conds.length === 1 ? (conds[0] ?? null) : { and: conds }
  }, [dashStatus, dashOwner, statusProp, ownerProp])

  if (depth > 0) return <p className="page-db__muted">Dashboards can&apos;t be nested.</p>
  if (!host) return <p className="page-db__muted">No database host is set up.</p>
  const Nested = nestedDatabaseView.current
  if (!Nested) return <p className="page-db__muted">Database view is not ready.</p>

  const save = (next: readonly Widget[]) => {
    if (locked) return
    props.onViewOptions?.({ ...view.options, widgets: widgetsToJson(next) })
  }
  const patch = (id: string, changes: Partial<Widget>) => {
    if (locked) return
    save(widgets.map((w) => (w.id === id ? { ...w, ...changes } : w)))
  }
  const moveWidget = (index: number, delta: -1 | 1) => {
    const to = index + delta
    if (to < 0 || to >= widgets.length) return
    const next = [...widgets]
    const [moved] = next.splice(index, 1)
    if (moved) next.splice(to, 0, moved)
    save(next)
  }
  const titleOf = (id: string) => databases.find((d) => d.id === id)?.title ?? id
  const hasFilters =
    widgets.length > 0 &&
    (Boolean(statusProp) || Boolean(ownerProp) || widgets.some((w) => (w.kind ?? 'view') !== 'text'))

  return (
    <div className="page-db__dash">
      <div className="page-db__cal-head page-db__dash-head">
        {locked ? null : (
          <button type="button" className="page-db__link-btn" onClick={() => setEditing(!editing)}>
            {editing ? 'Done editing' : 'Edit dashboard'}
          </button>
        )}
        {editing && !locked ? (
          <span className="page-db__muted">Pick a database, span or metric per widget.</span>
        ) : null}
        {hasFilters ? (
          <div className="page-db__dash-filters" role="search" aria-label="Dashboard filters">
            <span className="page-db__search-wrap">
              <Search size={13} aria-hidden="true" />
              <input
                type="search"
                className="page-db__search"
                aria-label="Filter dashboard widgets"
                placeholder="Filter dashboard…"
                value={dashSearch}
                onChange={(e) => setDashSearch(e.currentTarget.value)}
              />
            </span>
            {statusProp && (statusProp.type === 'status' || statusProp.type === 'select') ? (
              <Select
                aria-label={`Filter dashboard by ${statusProp.name}`}
                value={dashStatus}
                onChange={(e) => setDashStatus(e.currentTarget.value)}
              >
                <option value="">All {statusProp.name}</option>
                {statusProp.config.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            ) : null}
            {ownerProp && ownerProp.type === 'person' && ownerProp.config.people.length > 0 ? (
              <Select
                aria-label={`Filter dashboard by ${ownerProp.name}`}
                value={dashOwner}
                onChange={(e) => setDashOwner(e.currentTarget.value)}
              >
                <option value="">All {ownerProp.name}</option>
                {ownerProp.config.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            ) : null}
            {dashSearch || dashStatus || dashOwner ? (
              <button
                type="button"
                className="page-db__link-btn"
                onClick={() => {
                  setDashSearch('')
                  setDashStatus('')
                  setDashOwner('')
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="page-db__dash-grid">
        {widgets.map((w, idx) => {
          const kind = w.kind ?? 'view'
          const span = w.span ?? 'half'
          const dbInfo = databases.find((d) => d.id === w.databaseId)
          const numProps = (dbInfo?.properties ?? []).filter((p) => p.type === 'number')
          return (
            <section
              key={w.id}
              className={`page-db__dash-widget page-db__dash-widget--${span} page-db__dash-widget--${kind}`}
              data-span={span}
              data-kind={kind}
              style={{ height: widgetHeight(w) }}
            >
              {w.title && !editing ? <header className="page-db__dash-wtitle">{w.title}</header> : null}
              {editing && !locked ? (
                <div className="page-db__dash-tools">
                  <input
                    type="text"
                    className="page-db__input page-db__dash-title-input"
                    aria-label={`Widget title ${String(idx + 1)}`}
                    placeholder="Custom title (optional)"
                    defaultValue={w.title ?? ''}
                    onBlur={(e) => patch(w.id, { title: e.currentTarget.value.trim() || undefined })}
                  />
                  {kind !== 'text' ? (
                    <Select
                      aria-label={`Widget database for ${titleOf(w.databaseId)}`}
                      value={w.databaseId}
                      onChange={(e) => patch(w.id, { databaseId: e.currentTarget.value, viewId: undefined })}
                    >
                      {databases.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title}
                        </option>
                      ))}
                    </Select>
                  ) : null}
                  {kind === 'kpi' ? (
                    <>
                      <Select
                        aria-label={`Metric function for widget ${String(idx + 1)}`}
                        value={w.metricFn ?? 'count'}
                        onChange={(e) => patch(w.id, { metricFn: e.currentTarget.value as Calculation })}
                      >
                        {KPI_FNS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </Select>
                      {numProps.length > 0 ? (
                        <Select
                          aria-label={`Metric property for widget ${String(idx + 1)}`}
                          value={w.metricProperty ?? ''}
                          onChange={(e) => patch(w.id, { metricProperty: e.currentTarget.value || undefined })}
                        >
                          <option value="">Row count</option>
                          {numProps.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </Select>
                      ) : null}
                    </>
                  ) : null}
                  <Select
                    aria-label={`Widget span for ${titleOf(w.databaseId) || w.title || String(idx + 1)}`}
                    value={span}
                    onChange={(e) => patch(w.id, { span: e.currentTarget.value as WidgetSpan })}
                  >
                    {WIDGET_SPANS.map((sp) => (
                      <option key={sp} value={sp}>
                        Width: {sp}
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
                    className="page-db__icon-btn"
                    aria-label={`Move widget ${String(idx + 1)} up`}
                    disabled={idx === 0}
                    onClick={() => moveWidget(idx, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="page-db__icon-btn"
                    aria-label={`Move widget ${String(idx + 1)} down`}
                    disabled={idx === widgets.length - 1}
                    onClick={() => moveWidget(idx, 1)}
                  >
                    ↓
                  </button>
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

              {kind === 'text' ? (
                <div className="page-db__dash-text">
                  {editing && !locked ? (
                    <>
                      <input
                        type="text"
                        className="page-db__input"
                        aria-label={`Heading for text widget ${String(idx + 1)}`}
                        placeholder="Section heading"
                        defaultValue={w.textHeading ?? ''}
                        onBlur={(e) => patch(w.id, { textHeading: e.currentTarget.value.trim() || undefined })}
                      />
                      <textarea
                        className="page-db__input"
                        aria-label={`Body for text widget ${String(idx + 1)}`}
                        placeholder="Notes or summary…"
                        rows={3}
                        defaultValue={w.textBody ?? ''}
                        onBlur={(e) => patch(w.id, { textBody: e.currentTarget.value.trim() || undefined })}
                      />
                    </>
                  ) : (
                    <>
                      {w.textHeading ? <h3 className="page-db__dash-text-h">{w.textHeading}</h3> : null}
                      {w.textBody ? <p className="page-db__dash-text-p">{w.textBody}</p> : null}
                    </>
                  )}
                </div>
              ) : kind === 'kpi' ? (
                <KpiWidgetCard
                  host={host}
                  widget={w}
                  externalSearch={dashSearch}
                  externalFilter={sharedFilter}
                  now={props.now}
                />
              ) : (
                <ScrollBody>
                  <DashboardDepth.Provider value={depth + 1}>
                    <Nested
                      databaseId={w.databaseId}
                      host={host}
                      chrome="widget"
                      readOnly={locked}
                      externalSearch={dashSearch}
                      externalFilter={sharedFilter}
                      {...(w.viewId !== undefined ? { initialViewId: w.viewId ?? undefined } : {})}
                      {...(locked ? {} : { onViewChange: (viewId) => patch(w.id, { viewId }) })}
                    />
                  </DashboardDepth.Provider>
                </ScrollBody>
              )}
            </section>
          )
        })}
      </div>

      {editing && !locked ? (
        <div className="page-db__dash-add">
          {databases.length > 0 ? (
            <Select
              aria-label="Add a widget"
              value=""
              onChange={(e) => {
                const databaseId = e.currentTarget.value
                if (databaseId === '') return
                save([...widgets, { id: newWidgetId(), databaseId }])
              }}
            >
              <option value="">Add a view widget…</option>
              {databases.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </Select>
          ) : null}
          {databases.length > 0 ? (
            <button
              type="button"
              className="page-db__btn"
              onClick={() =>
                save([
                  ...widgets,
                  {
                    id: newWidgetId(),
                    kind: 'kpi',
                    databaseId: databases[0]?.id ?? '',
                    span: 'third',
                    height: 'short',
                    metricFn: 'count',
                    metricLabel: 'Total items',
                  },
                ])
              }
            >
              + KPI metric
            </button>
          ) : null}
          <button
            type="button"
            className="page-db__btn"
            onClick={() =>
              save([
                ...widgets,
                {
                  id: newWidgetId(),
                  kind: 'text',
                  databaseId: '',
                  span: 'full',
                  height: 'short',
                  textHeading: 'Overview',
                  textBody: 'Add key context or goals for this dashboard.',
                },
              ])
            }
          >
            + Text block
          </button>
        </div>
      ) : null}

      {widgets.length === 0 && !editing && !locked ? (
        <p className="page-db__muted">No widgets yet. Edit the dashboard to add one.</p>
      ) : null}
    </div>
  )
}
