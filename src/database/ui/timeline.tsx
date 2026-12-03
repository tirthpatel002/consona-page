import { useRef, useState } from 'react'
import type { DateValue } from '../types'
import { PX_PER_DAY, axisRange, barsOf, dayOf, dragBar, monthTicks, withBounds, type Zoom } from './timelineModel'
import type { ViewBodyProps } from './views'

export function TimelineView(props: ViewBodyProps) {
  const { view, schema, rows, locked, now } = props
  const dateProps = schema.properties.filter((p) => p.type === 'date')
  const chosen = typeof view.options['dateProperty'] === 'string' ? view.options['dateProperty'] : ''
  const dateProp = dateProps.find((p) => p.id === chosen) ?? dateProps[0]
  const zoom: Zoom = view.options['zoom'] === 'day' || view.options['zoom'] === 'month' ? view.options['zoom'] : 'week'
  const title = props.columns.find((c) => c.property.type === 'title')?.property
  const [drag, setDrag] = useState<{ id: string; edge: 'move' | 'start' | 'end'; delta: number } | null>(null)
  const origin = useRef(0)

  if (!dateProp) return <p className="page-db__muted">Add a date property to use the timeline.</p>
  const px = PX_PER_DAY[zoom]
  const bars = barsOf(rows, dateProp.id)
  const today = dayOf(new Date(now).toISOString())
  const { from, to } = axisRange(bars, today)
  const width = (to - from + 1) * px
  const byId = new Map(bars.map((b) => [b.id, b]))
  const name = (id: string) => String(rows.find((r) => r.id === id)?.values[title?.id ?? ''] ?? '') || 'Untitled'
  const undated = rows.filter((r) => !byId.has(r.id))

  const begin = (e: React.PointerEvent, id: string, edge: 'move' | 'start' | 'end') => {
    if (locked) return
    e.currentTarget.setPointerCapture(e.pointerId)
    origin.current = e.clientX
    setDrag({ id, edge, delta: 0 })
  }
  const moveTo = (e: React.PointerEvent) => {
    if (!drag) return
    setDrag({ ...drag, delta: Math.round((e.clientX - origin.current) / px) })
  }
  const finish = () => {
    if (!drag) return
    const bar = byId.get(drag.id)
    const row = rows.find((r) => r.id === drag.id)
    setDrag(null)
    if (!bar || !row || drag.delta === 0) return
    const next = dragBar(bar, drag.edge, drag.delta)
    props.onCell(row.id, dateProp, withBounds(row.values[dateProp.id] as DateValue | undefined, next.start, next.end))
  }

  return (
    <div className="page-db__timeline" data-zoom={zoom}>
      <div className="page-db__cal-head">
        <span className="page-db__muted">Zoom</span>
        {(['day', 'week', 'month'] as const).map((z) => (
          <button
            key={z}
            type="button"
            className={`page-db__btn${zoom === z ? ' is-active' : ''}`}
            aria-pressed={zoom === z}
            disabled={locked}
            onClick={() => props.onViewOptions?.({ ...view.options, zoom: z })}
          >
            {z[0]?.toUpperCase()}
            {z.slice(1)}
          </button>
        ))}
        {dateProps.length > 1 ? (
          <select
            aria-label="Timeline date property"
            value={dateProp.id}
            disabled={locked}
            onChange={(e) => props.onViewOptions?.({ ...view.options, dateProperty: e.currentTarget.value })}
          >
            {dateProps.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      <div className="page-db__tl-scroll">
        <div className="page-db__tl-canvas" style={{ width }}>
          <div className="page-db__tl-axis">
            {monthTicks(from, to).map((t) => (
              <span key={t.at} className="page-db__tl-tick" style={{ left: t.at * px }}>
                {t.label}
              </span>
            ))}
          </div>
          <div className="page-db__tl-today" style={{ left: (today - from) * px }} aria-hidden="true" />
          {bars.map((b) => {
            const live = drag?.id === b.id ? dragBar(b, drag.edge, drag.delta) : b
            return (
              <div key={b.id} className="page-db__tl-row" data-row={b.id}>
                <div
                  className="page-db__tl-bar"
                  role="button"
                  tabIndex={0}
                  style={{ left: (live.start - from) * px, width: (live.end - live.start + 1) * px }}
                  onPointerDown={(e) => begin(e, b.id, 'move')}
                  onPointerMove={moveTo}
                  onPointerUp={finish}
                  onDoubleClick={() => props.onOpen(b.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') props.onOpen(b.id)
                    if (locked) return
                    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
                    const row = rows.find((r) => r.id === b.id)
                    if (step && row) {
                      const next = dragBar(b, 'move', step)
                      props.onCell(
                        row.id,
                        dateProp,
                        withBounds(row.values[dateProp.id] as DateValue | undefined, next.start, next.end),
                      )
                    }
                  }}
                >
                  <span
                    className="page-db__tl-handle page-db__tl-handle--start"
                    hidden={px * (live.end - live.start + 1) < 40}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      begin(e, b.id, 'start')
                    }}
                    onPointerMove={moveTo}
                    onPointerUp={finish}
                  />
                  <span className="page-db__tl-label">{name(b.id)}</span>
                  <span
                    className="page-db__tl-handle page-db__tl-handle--end"
                    hidden={px * (live.end - live.start + 1) < 40}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      begin(e, b.id, 'end')
                    }}
                    onPointerMove={moveTo}
                    onPointerUp={finish}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {undated.length ? (
        <details className="page-db__cal-undated">
          <summary>No date ({undated.length})</summary>
          {undated.map((r) => (
            <div key={r.id} className="page-db__cal-undated-row">
              <button type="button" className="page-db__link-btn" onClick={() => props.onOpen(r.id)}>
                {name(r.id)}
              </button>
              {locked ? null : (
                <input
                  type="date"
                  aria-label={`Set date for ${name(r.id)}`}
                  onChange={(e) => {
                    if (e.currentTarget.value) props.onCell(r.id, dateProp, { start: e.currentTarget.value })
                  }}
                />
              )}
            </div>
          ))}
        </details>
      ) : null}
    </div>
  )
}
