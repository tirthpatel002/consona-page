import { useEffect, useRef, useState } from 'react'
import type { DateValue } from '../types'
import {
  PX_PER_DAY,
  ZOOMS,
  axisRange,
  axisTicks,
  todayInWindow,
  barColour,
  fitPx,
  planLabels,
  monthBands,
  dependencyLinks,
  barsOf,
  dayOf,
  dragBar,
  isoOfDay,
  openingScrollLeft,
  todayScrollLeft,
  withBounds,
  zoomOf,
} from './timelineModel'
import type { ViewBodyProps } from './views'
import { Select } from './select'
import { DateInput } from './dateInput'

export function TimelineView(props: ViewBodyProps) {
  const { view, schema, rows, locked, now } = props
  const dateProps = schema.properties.filter((p) => p.type === 'date')
  const chosen = typeof view.options['dateProperty'] === 'string' ? view.options['dateProperty'] : ''
  const dateProp = dateProps.find((p) => p.id === chosen) ?? dateProps[0]
  const zoom = zoomOf(view.options['zoom'])
  const title = props.columns.find((c) => c.property.type === 'title')?.property
  const [drag, setDrag] = useState<{ id: string; edge: 'move' | 'start' | 'end'; delta: number } | null>(null)
  const origin = useRef(0)
  const [ghost, setGhost] = useState<number | null>(null)
  const [showNames, setShowNames] = useState(true)
  const [scrolled, setScrolled] = useState(0)
  const [viewWidth, setViewWidth] = useState(0)
  // Below the phone breakpoint the row column carries the names, so bars go without labels.
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 480)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  // Hooks stay above the early return; these are safe to compute without a date property.
  const bars = dateProp ? barsOf(rows, dateProp.id) : []
  const today = dayOf(new Date(now).toISOString())
  const { from, to } = axisRange(bars, today)
  // Fit puts the whole date range in the visible width, so no row with dates is off-screen.
  const px = zoom === 'fit' ? fitPx(from, to, viewWidth) : PX_PER_DAY[zoom]
  // Open on the first project rather than on the empty weeks before it.
  const openAt = openingScrollLeft(from, bars, today, px, true)
  const positioned = useRef<string | null>(null)
  useEffect(() => {
    const onResize = () => {
      setPhone(window.innerWidth <= 480)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
    }
  }, [])
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    setViewWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      setViewWidth(el.clientWidth)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])
  // Position scrollLeft once per view when data first mounts; never snap back on zoom, resize, or edits.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || positioned.current === view.id) return
    positioned.current = view.id
    el.scrollLeft = openAt
  }, [view.id, openAt])

  if (!dateProp) return <p className="page-db__muted">Add a date property to use the timeline.</p>
  const width = (to - from + 1) * px
  const byId = new Map(bars.map((b) => [b.id, b]))
  const name = (id: string) => String(rows.find((r) => r.id === id)?.values[title?.id ?? ''] ?? '') || 'Untitled'
  const depId = typeof view.options['dependencies'] === 'string' ? view.options['dependencies'] : ''
  const links = depId
    ? dependencyLinks(bars, (id) => props.stored?.get(id)?.values[depId] as readonly string[] | undefined)
    : []
  const rowIndex = new Map(bars.map((b, i) => [b.id, i]))
  const undated = rows.filter((r) => !byId.has(r.id))
  const colourProps = schema.properties.filter((p) => p.type === 'select' || p.type === 'status')
  const colourBy = typeof view.options['colourBy'] === 'string' ? view.options['colourBy'] : ''
  const colourOf = (id: string): string | null => {
    if (!colourBy) return null
    const row = rows.find((r) => r.id === id)
    return row ? barColour(schema, colourBy, row.values) : null
  }
  const todayLeft = (today - from) * px
  const todayInView = todayInWindow(todayLeft, scrolled, viewWidth)
  const ticks = axisTicks(from, to, px, zoom)
  const bands = monthBands(from, to)
  // Where each name goes: inside its bar, beside it, or nowhere when it would collide or run off the grid.
  const labelPlan = planLabels(bars, name, from, px, width, phone)
  // A name drawn beside its bar ends before the next month divider: running across two dividers reads as text
  // painted over the grid. The whole name stays in the label's title.
  const bandEdges = bands.map((b) => b.at * px)
  // The row column sizes to the longest name it has to hold.
  const longestName = bars.reduce((n, b) => Math.max(n, name(b.id).length), 0)
  // A fixed, smaller column: the axis is the point of a timeline, so the names take what a name needs and the
  // rest of the block goes to the dates. A name that does not fit is cut with an ellipsis, its full text in the
  // button's title.
  const namesWidth = `${String(Math.min(11, Math.max(8, longestName * 0.62 + 1.6)))}rem`
  /** Brings today back into view, a third in from the left edge. */
  const jumpToToday = () => {
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = todayScrollLeft(from, today, px, el.clientWidth)
  }

  /** Arrow keys move one end by a day: the keyboard's version of dragging that handle. */
  const nudge = (e: React.KeyboardEvent, id: string, edge: 'start' | 'end') => {
    if (locked) return
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    const bar = byId.get(id)
    const row = rows.find((r) => r.id === id)
    if (!bar || !row) return
    const next = dragBar(bar, edge, step)
    props.onCell(row.id, dateProp, withBounds(row.values[dateProp.id] as DateValue | undefined, next.start, next.end))
  }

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
        <button
          type="button"
          className="page-db__btn page-db__tl-colbtn"
          aria-pressed={showNames}
          aria-label={showNames ? 'Hide row names' : 'Show row names'}
          title={showNames ? 'Hide row names' : 'Show row names'}
          onClick={() => {
            setShowNames((shown) => !shown)
          }}
        >
          {showNames ? '\u00ab' : '\u00bb'}
        </button>
        {dateProps.length > 1 ? (
          <Select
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
          </Select>
        ) : null}
        {colourProps.length ? (
          <Select
            aria-label="Colour bars by"
            value={colourBy}
            disabled={locked}
            onChange={(e) => props.onViewOptions?.({ ...view.options, colourBy: e.currentTarget.value })}
          >
            <option value="">No colour</option>
            {colourProps.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        ) : null}
        <span className="page-db__tl-spacer" />
        <Select
          aria-label="Timeline zoom"
          value={zoom}
          disabled={locked}
          onChange={(e) => props.onViewOptions?.({ ...view.options, zoom: e.currentTarget.value })}
        >
          {ZOOMS.map((z) => (
            <option key={z.id} value={z.id}>
              {z.label}
            </option>
          ))}
        </Select>
        <button type="button" className="page-db__btn" onClick={jumpToToday}>
          Today
        </button>
      </div>
      <div className="page-db__timeline-body">
        {showNames ? (
          <div className="page-db__tl-names" style={{ width: namesWidth }}>
            <div className="page-db__tl-names-head" />
            {bars.map((b) => (
              <button
                key={b.id}
                type="button"
                className="page-db__tl-name"
                title={name(b.id)}
                onClick={() => props.onOpen(b.id)}
              >
                {name(b.id)}
              </button>
            ))}
          </div>
        ) : null}
        <div
          className="page-db__tl-scroll"
          ref={scrollRef}
          onScroll={(e) => {
            setScrolled(e.currentTarget.scrollLeft)
          }}
        >
          <div className="page-db__tl-canvas" style={{ width }}>
            <div className="page-db__tl-axis">
              <div className="page-db__tl-bands">
                {bands.map((b) => (
                  <span key={b.at} className="page-db__tl-band" style={{ left: b.at * px, width: b.days * px }}>
                    {b.days * px >= 96 ? b.label : b.days * px >= 40 ? b.short : null}
                  </span>
                ))}
              </div>
              <div className="page-db__tl-ticks">
                {ticks.map((t) => (
                  <span
                    key={t.at}
                    className={`page-db__tl-tick${t.major ? ' is-major' : ''}`}
                    style={{ left: t.at * px }}
                  >
                    {t.label}
                  </span>
                ))}
              </div>
            </div>
            {ticks.map((t) => (
              <span
                key={`grid-${String(t.at)}`}
                className={`page-db__tl-gridline${t.major ? ' is-major' : ''}`}
                style={{ left: t.at * px }}
                aria-hidden="true"
              />
            ))}
            <div className="page-db__tl-today" style={{ left: todayLeft }}>
              {todayInView ? <span className="page-db__tl-today-chip">Today</span> : null}
            </div>
            {todayLeft < scrolled - 1 ? (
              <span className="page-db__tl-today-edge" style={{ left: scrolled + 4 }}>
                {`\u2190 Today`}
              </span>
            ) : null}
            {viewWidth > 0 && todayLeft > scrolled + viewWidth ? (
              <span className="page-db__tl-today-edge" style={{ left: scrolled + viewWidth - 64 }}>
                {`Today \u2192`}
              </span>
            ) : null}
            {links.length ? (
              <svg className="page-db__tl-links" width={width} height={bars.length * 32 + 24} aria-hidden="true">
                {links.map((l) => {
                  const a = rowIndex.get(l.from) ?? 0
                  const b = rowIndex.get(l.to) ?? 0
                  const x1 = (l.fromEnd - from + 1) * px
                  const x2 = (l.toStart - from) * px
                  const y1 = 24 + a * 32 + 16
                  const y2 = 24 + b * 32 + 16
                  const mid = Math.max(x1 + 6, x2 - 6)
                  return (
                    <path
                      key={`${l.from}>${l.to}`}
                      className={l.conflict ? 'page-db__tl-link is-conflict' : 'page-db__tl-link'}
                      d={`M${String(x1)} ${String(y1)} H${String(mid)} V${String(y2)} H${String(x2)}`}
                    />
                  )
                })}
              </svg>
            ) : null}
            {bars.map((b) => {
              const live = drag?.id === b.id ? dragBar(b, drag.edge, drag.delta) : b
              const single = live.start === live.end
              const plan = labelPlan.get(b.id) ?? { where: 'none' as const, left: 0 }
              return (
                <div key={b.id} className="page-db__tl-row" data-row={b.id}>
                  <div
                    className={`page-db__tl-bar${single ? ' is-point' : ''}${
                      colourOf(b.id) ? ` page-db__chip--${String(colourOf(b.id))}` : ''
                    }`}
                    role="button"
                    tabIndex={0}
                    style={{
                      left: (live.start - from) * px,
                      width: single ? Math.max(px, 14) : (live.end - live.start + 1) * px,
                    }}
                    title={`${isoOfDay(live.start)}${live.end > live.start ? ` to ${isoOfDay(live.end)}` : ''}`}
                    onPointerDown={(e) => begin(e, b.id, 'move')}
                    onPointerMove={moveTo}
                    onPointerUp={finish}
                    onPointerCancel={() => setDrag(null)}
                    onDoubleClick={() => props.onOpen(b.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') props.onOpen(b.id)
                      if (locked) return
                      const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
                      if (!step) return
                      e.preventDefault()
                      const row = rows.find((r) => r.id === b.id)
                      if (row) {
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
                      role="separator"
                      aria-orientation="horizontal"
                      aria-label={`${name(b.id)} start`}
                      aria-valuenow={live.start}
                      aria-valuetext={isoOfDay(live.start)}
                      aria-valuemin={live.start}
                      aria-valuemax={live.end}
                      tabIndex={locked ? -1 : 0}
                      data-narrow={px * (live.end - live.start + 1) < 40 || undefined}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        begin(e, b.id, 'start')
                      }}
                      onPointerMove={moveTo}
                      onPointerUp={finish}
                      onPointerCancel={() => setDrag(null)}
                      onKeyDown={(e) => nudge(e, b.id, 'start')}
                    />
                    {single ? (
                      <span className="page-db__tl-dot" aria-hidden="true" />
                    ) : plan.where === 'inside' ? (
                      <span className="page-db__tl-label">{name(b.id)}</span>
                    ) : null}
                    <span
                      className="page-db__tl-handle page-db__tl-handle--end"
                      role="separator"
                      aria-orientation="horizontal"
                      aria-label={`${name(b.id)} end`}
                      aria-valuenow={live.end}
                      aria-valuetext={isoOfDay(live.end)}
                      aria-valuemin={live.start}
                      aria-valuemax={live.end}
                      tabIndex={locked ? -1 : 0}
                      data-narrow={px * (live.end - live.start + 1) < 40 || undefined}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        begin(e, b.id, 'end')
                      }}
                      onPointerMove={moveTo}
                      onPointerUp={finish}
                      onPointerCancel={() => setDrag(null)}
                      onKeyDown={(e) => nudge(e, b.id, 'end')}
                    />
                  </div>
                  {plan.where === 'right' || plan.where === 'left' ? (
                    <span
                      className={`page-db__tl-label page-db__tl-label--out${plan.where === 'left' ? ' is-left' : ''}`}
                      style={{
                        left: plan.left,
                        maxWidth: Math.max(40, (bandEdges.find((e) => e > plan.left + 2) ?? width) - plan.left - 6),
                      }}
                      title={name(b.id)}
                    >
                      {name(b.id)}
                    </span>
                  ) : null}
                </div>
              )
            })}
            {locked || !props.onAddRowValues ? null : (
              <div
                className="page-db__tl-row page-db__tl-row--new"
                role="button"
                tabIndex={0}
                aria-label="Add an item on a day"
                title="Click a day to add an item"
                onMouseMove={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  setGhost(from + Math.floor((e.clientX - box.left) / px))
                }}
                onMouseLeave={() => {
                  setGhost(null)
                }}
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  const day = from + Math.floor((e.clientX - box.left) / px)
                  props.onAddRowValues?.({ [dateProp.id]: { start: isoOfDay(day) } })
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') props.onAddRowValues?.({ [dateProp.id]: { start: isoOfDay(today) } })
                }}
              >
                {ghost === null ? (
                  <span className="page-db__tl-newhint">+ Add an item</span>
                ) : (
                  <span className="page-db__tl-ghost" style={{ left: (ghost - from) * px, width: px }}>
                    <span className="page-db__tl-ghost-plus">+ {isoOfDay(ghost)}</span>
                  </span>
                )}
              </div>
            )}
          </div>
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
                <DateInput
                  aria-label={`Set date for ${name(r.id)}`}
                  value=""
                  placeholder="Set date"
                  onChange={(v) => {
                    if (v) props.onCell(r.id, dateProp, { start: v })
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
