import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Popover } from '../../editor/core'
import type { DateValue, StoredRow } from '../types'
import { dayAnchor } from '../query'
import {
  isoDay,
  isWeekendDay,
  monthDays,
  moveDate,
  openingMonth,
  resizeDateEnd,
  rowsByDay,
  shiftMonth,
  weekDays,
  weekSpanSegments,
} from './calendarModel'
import { CellDisplay } from './cells'
import { colorsFor } from './model'
import { rowIconNode } from './rowIcon'
import type { ViewBodyProps } from './views'
import { Select } from './select'
import { DateInput } from './dateInput'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

type CalMode = 'month' | 'week' | 'day'

/** The month a calendar opens on: `iso` read in the reader's own time zone. */
function cursorFor(iso: string, timeZone?: string) {
  const opened = dayAnchor(Date.parse(`${iso}T00:00:00Z`), timeZone)
  const d = new Date(opened)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: isoDay(opened) }
}

export function CalendarView(props: ViewBodyProps) {
  const { view, schema, rows, columns, locked, now, timeZone } = props
  const dateProps = schema.properties.filter((p) => p.type === 'date')
  const chosen = typeof view.options['dateProperty'] === 'string' ? view.options['dateProperty'] : ''
  const dateProp = dateProps.find((p) => p.id === chosen) ?? dateProps[0]
  const mode: CalMode = view.options['mode'] === 'week' ? 'week' : view.options['mode'] === 'day' ? 'day' : 'month'
  const weekStart = view.options['weekStart'] === 1 ? 1 : 0
  const hideWeekends = view.options['hideWeekends'] === true
  const anchor = dayAnchor(now, timeZone)
  const today = isoDay(anchor)
  const rowDays = dateProp ? rows.map((r) => (r.values[dateProp.id] as DateValue | undefined)?.start ?? '') : []
  const openMonth = openingMonth(today, rowDays)
  const [cursor, setCursor] = useState(() => cursorFor(openMonth, timeZone))
  const navigated = useRef(false)
  useEffect(() => {
    if (navigated.current) return
    const next = cursorFor(openMonth, timeZone)
    setCursor((current) =>
      current.year === next.year && current.month === next.month && current.day === next.day ? current : next,
    )
  }, [openMonth, timeZone])
  const [over, setOver] = useState<string | null>(null)
  const [morePopoverDay, setMorePopoverDay] = useState<string | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)
  const [rooms, setRooms] = useState<Record<string, number>>({})
  const [dense, setDense] = useState(false)

  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid || mode === 'day') return
    const measure = () => {
      const next: Record<string, number> = {}
      const first = grid.querySelector<HTMLElement>('.page-db__cal-day')
      const cellW = first?.clientWidth ?? 0
      setDense(cellW > 0 && cellW < 64)
      for (const cell of grid.querySelectorAll<HTMLElement>('.page-db__cal-day')) {
        const key = cell.dataset['day'] ?? ''
        const cs = getComputedStyle(cell)
        const pitch = Number.parseFloat(cs.getPropertyValue('--cal-pitch')) || 22
        const num = cell.querySelector<HTMLElement>('.page-db__cal-num')
        const numH = num?.getBoundingClientRect().height ?? 0
        const gap = Number.parseFloat(cs.rowGap || '0') || 0
        const avail = cell.clientHeight - numH - gap * 2
        const total = Number(cell.dataset['count'] ?? '0')
        if (!cell.clientHeight) {
          next[key] = total
          continue
        }
        let cap = Math.max(0, Math.floor(avail / pitch))
        if (total > cap) cap = Math.max(0, Math.floor((avail - pitch) / pitch))
        next[key] = cap
      }
      setRooms((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(grid)
    return () => {
      observer.disconnect()
    }
  }, [mode, cursor.year, cursor.month, cursor.day, weekStart, hideWeekends, dateProp?.id, rows])

  const title = columns.find((c) => c.property.type === 'title')?.property
  const badgeCols = columns
    .filter((c) => c.visible && c.property.type !== 'title' && c.property.id !== dateProp?.id)
    .slice(0, 2)

  if (!dateProp) return <p className="page-db__muted">Add a date property to use the calendar.</p>

  const allDays =
    mode === 'day'
      ? [cursor.day]
      : mode === 'week'
        ? weekDays(cursor.day, weekStart)
        : monthDays(cursor.year, cursor.month, weekStart)
  const visibleDays = mode === 'day' ? allDays : hideWeekends ? allDays.filter((d) => !isWeekendDay(d)) : allDays
  const colCount = mode === 'day' ? 1 : hideWeekends ? 5 : 7
  const weeks: string[][] = []
  for (let i = 0; i < visibleDays.length; i += colCount) {
    weeks.push(visibleDays.slice(i, i + colCount))
  }

  const byDay = rowsByDay(rows, dateProp.id, new Set(visibleDays))
  const undated = rows.filter((r) => r.values[dateProp.id] === undefined)
  const label =
    mode === 'day'
      ? cursor.day
      : mode === 'week'
        ? `${visibleDays[0] ?? ''} to ${visibleDays[visibleDays.length - 1] ?? ''}`
        : `${MONTHS[cursor.month] ?? ''} ${String(cursor.year)}`

  const go = (by: number) => {
    navigated.current = true
    if (mode === 'day') {
      const d = Date.parse(`${cursor.day}T00:00:00Z`) + by * 86_400_000
      const date = new Date(d)
      setCursor({ year: date.getUTCFullYear(), month: date.getUTCMonth(), day: isoDay(d) })
    } else if (mode === 'week') {
      const d = Date.parse(`${cursor.day}T00:00:00Z`) + by * 7 * 86_400_000
      const date = new Date(d)
      setCursor({ year: date.getUTCFullYear(), month: date.getUTCMonth(), day: isoDay(d) })
    } else {
      const next = shiftMonth(cursor.year, cursor.month, by)
      setCursor({ ...next, day: isoDay(Date.UTC(next.year, next.month, 1)) })
    }
  }
  const setMode = (next: CalMode) => {
    navigated.current = true
    props.onViewOptions?.({ ...view.options, mode: next })
  }
  const dropOn = (rowId: string, day: string, isResize: boolean) => {
    if (locked) return
    const row = rows.find((r) => r.id === rowId)
    if (!row) return
    const current = row.values[dateProp.id] as DateValue | undefined
    if (isResize) {
      const resized = resizeDateEnd(current, day)
      if (resized) props.onCell(rowId, dateProp, resized)
    } else {
      props.onCell(rowId, dateProp, moveDate(current, day))
    }
  }
  const nameOf = (row: StoredRow) => String(row.values[title?.id ?? ''] ?? '') || 'Untitled'
  const orderedWeekdays = (weekStart === 1 ? [...WEEKDAYS.slice(1), 'Sun'] : WEEKDAYS).filter((d) =>
    hideWeekends ? d !== 'Sat' && d !== 'Sun' : true,
  )

  const renderBadges = (row: StoredRow) =>
    badgeCols.map((col) => {
      const v = row.values[col.property.id]
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return null
      return (
        <span key={col.property.id} className="page-db__cal-badge">
          <CellDisplay property={col.property} row={row} />
        </span>
      )
    })

  return (
    <div className="page-db__calendar" data-mode={mode}>
      <div className="page-db__cal-head">
        <button type="button" className="page-db__btn" aria-label="Previous" onClick={() => go(-1)}>
          ‹
        </button>
        <button
          type="button"
          className="page-db__btn"
          onClick={() => {
            navigated.current = true
            const d = new Date(anchor)
            setCursor({ year: d.getUTCFullYear(), month: d.getUTCMonth(), day: today })
          }}
        >
          Today
        </button>
        <button type="button" className="page-db__btn" aria-label="Next" onClick={() => go(1)}>
          ›
        </button>
        <strong className="page-db__cal-label" aria-live="polite">
          {label}
        </strong>
        <span className="page-db__cal-modes">
          {(['month', 'week', 'day'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`page-db__btn${mode === m ? ' is-active' : ''}`}
              aria-pressed={mode === m}
              disabled={locked}
              onClick={() => setMode(m)}
            >
              {m === 'month' ? 'Month' : m === 'week' ? 'Week' : 'Day'}
            </button>
          ))}
        </span>
        {dateProps.length > 1 ? (
          <Select
            aria-label="Calendar date property"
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
      </div>

      {mode === 'day' ? (
        <div className="page-db__cal-dayview" data-day={cursor.day} aria-label={`Day view for ${cursor.day}`}>
          <div className="page-db__cal-dayview-head">
            <span>{cursor.day === today ? `${cursor.day} (Today)` : cursor.day}</span>
            {locked ? null : (
              <button
                type="button"
                className="page-db__btn"
                aria-label={`New on ${cursor.day}`}
                onClick={() => props.onAddRowValues?.({ [dateProp.id]: { start: cursor.day } })}
              >
                + New item
              </button>
            )}
          </div>
          {(byDay.get(cursor.day) ?? []).length === 0 ? (
            <p className="page-db__muted">No items scheduled on this day.</p>
          ) : (
            <div className="page-db__cal-dayview-list">
              {(byDay.get(cursor.day) ?? []).map((r) => {
                const colors = colorsFor(schema, view, r, now)
                const dv = r.values[dateProp.id] as DateValue | undefined
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`page-db__cal-item page-db__cal-dayview-card${colors.row ? ` page-db__tint--${colors.row}` : ''}${colors.rowText ? ` page-db__text--${colors.rowText}` : ''}`}
                    data-row={r.id}
                    onClick={() => props.onOpen(r.id)}
                  >
                    <span className="page-db__cal-item-main">
                      {r.icon ? (
                        <span className="page-db__row-icon" aria-hidden="true">
                          {rowIconNode(r.icon)}
                        </span>
                      ) : null}
                      <span className="page-db__cal-item-title">{nameOf(r)}</span>
                      {dv?.end ? (
                        <span className="page-db__muted">
                          {dv.start} → {dv.end}
                        </span>
                      ) : dv?.start && dv.start.length > 10 ? (
                        <span className="page-db__muted">{dv.start.slice(11, 16)}</span>
                      ) : null}
                    </span>
                    <span className="page-db__cal-badges">{renderBadges(r)}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        <div
          className={`page-db__cal-grid page-db__cal-grid--weeks${dense ? ' is-dense' : ''}`}
          role="grid"
          aria-label={label}
          ref={gridRef}
          style={{ '--cal-cols': colCount } as React.CSSProperties}
        >
          <div className="page-db__cal-dow-row" role="row">
            {orderedWeekdays.map((d) => (
              <div key={d} className="page-db__cal-dow" role="columnheader">
                {d}
              </div>
            ))}
          </div>
          {weeks.map((week, wi) => {
            const { segments, laneCount, multiDayIds } = weekSpanSegments(week, rows, dateProp.id)
            return (
              <div key={week[0] ?? String(wi)} className="page-db__cal-week" role="row">
                {segments.length > 0 && !dense ? (
                  <div
                    className="page-db__cal-spans"
                    style={{ '--cal-cols': colCount, '--cal-lanes': laneCount } as React.CSSProperties}
                  >
                    {segments.map((seg) => {
                      const colors = colorsFor(schema, view, seg.row, now)
                      return (
                        <div
                          key={`${seg.row.id}-${String(seg.startCol)}`}
                          className={`page-db__cal-span-wrap${seg.continuesLeft ? ' cont-left' : ''}${seg.continuesRight ? ' cont-right' : ''}`}
                          style={{
                            gridColumn: `${String(seg.startCol + 1)} / span ${String(seg.span)}`,
                            gridRow: seg.lane + 1,
                          }}
                        >
                          <button
                            type="button"
                            className={`page-db__cal-item page-db__cal-span${colors.row ? ` page-db__tint--${colors.row}` : ''}${colors.rowText ? ` page-db__text--${colors.rowText}` : ''}`}
                            draggable={!locked}
                            data-row={seg.row.id}
                            data-span={seg.span}
                            title={nameOf(seg.row)}
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', seg.row.id)
                              e.dataTransfer.setData('application/x-cal-mode', 'move')
                              e.dataTransfer.effectAllowed = 'move'
                            }}
                            onClick={() => props.onOpen(seg.row.id)}
                          >
                            {seg.row.icon ? (
                              <span className="page-db__row-icon" aria-hidden="true">
                                {rowIconNode(seg.row.icon)}
                              </span>
                            ) : null}
                            <span className="page-db__cal-item-title">{nameOf(seg.row)}</span>
                          </button>
                          {!locked && !seg.continuesRight ? (
                            <span
                              className="page-db__cal-resize"
                              role="slider"
                              aria-label={`Resize end date for ${nameOf(seg.row)}`}
                              aria-valuenow={seg.span}
                              tabIndex={0}
                              draggable
                              data-resize-row={seg.row.id}
                              onDragStart={(e) => {
                                e.stopPropagation()
                                e.dataTransfer.setData('text/plain', seg.row.id)
                                e.dataTransfer.setData('application/x-cal-mode', 'resize-end')
                                e.dataTransfer.effectAllowed = 'move'
                              }}
                              onKeyDown={(e) => {
                                const dv = seg.row.values[dateProp.id] as DateValue | undefined
                                if (!dv) return
                                const curEnd = (dv.end ?? dv.start).slice(0, 10)
                                const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
                                if (!delta) return
                                e.preventDefault()
                                const nextDay = isoDay(Date.parse(`${curEnd}T00:00:00Z`) + delta * 86_400_000)
                                const resized = resizeDateEnd(dv, nextDay)
                                if (resized) props.onCell(seg.row.id, dateProp, resized)
                              }}
                            />
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                ) : null}
                <div
                  className="page-db__cal-week-days"
                  style={!dense && laneCount > 0 ? ({ '--cal-lanes': laneCount } as React.CSSProperties) : undefined}
                >
                  {week.map((day) => {
                    const inMonth = mode === 'week' || Number(day.slice(5, 7)) - 1 === cursor.month
                    const allForDay = byDay.get(day) ?? []
                    const singleDayList = dense ? allForDay : allForDay.filter((r) => !multiDayIds.has(r.id))
                    const room = rooms[day] ?? singleDayList.length
                    const shown = singleDayList.slice(0, room)
                    const rest = singleDayList.length - shown.length
                    return (
                      <div
                        key={day}
                        role="gridcell"
                        data-day={day}
                        className={`page-db__cal-day${inMonth ? '' : ' is-outside'}${day === today ? ' is-today' : ''}${over === day ? ' is-over' : ''}`}
                        data-count={singleDayList.length}
                        onDragOver={(e) => {
                          if (locked) return
                          e.preventDefault()
                          setOver(day)
                        }}
                        onDragLeave={() => setOver(null)}
                        onDrop={(e) => {
                          e.preventDefault()
                          setOver(null)
                          const id = e.dataTransfer.getData('text/plain')
                          const dragMode = e.dataTransfer.getData('application/x-cal-mode')
                          if (id) dropOn(id, day, dragMode === 'resize-end')
                        }}
                      >
                        <div
                          className="page-db__cal-num"
                          style={
                            !dense && laneCount > 0 ? { marginBottom: `${String(laneCount * 24 + 4)}px` } : undefined
                          }
                        >
                          <span>{Number(day.slice(8, 10))}</span>
                          {dense && allForDay.length > 0 ? (
                            <span className="page-db__cal-count" aria-label={`${String(allForDay.length)} on this day`}>
                              {allForDay.length}
                            </span>
                          ) : null}
                          {locked ? null : (
                            <button
                              type="button"
                              className="page-db__link-btn page-db__cal-add"
                              aria-label={`New on ${day}`}
                              onClick={() => props.onAddRowValues?.({ [dateProp.id]: { start: day } })}
                            >
                              +
                            </button>
                          )}
                        </div>
                        {shown.map((r) => {
                          const colors = colorsFor(schema, view, r, now)
                          return (
                            <div key={r.id} className="page-db__cal-item-wrap">
                              <button
                                type="button"
                                className={`page-db__cal-item${colors.row ? ` page-db__tint--${colors.row}` : ''}${colors.rowText ? ` page-db__text--${colors.rowText}` : ''}`}
                                draggable={!locked}
                                data-row={r.id}
                                title={nameOf(r)}
                                onDragStart={(e) => {
                                  e.dataTransfer.setData('text/plain', r.id)
                                  e.dataTransfer.setData('application/x-cal-mode', 'move')
                                  e.dataTransfer.effectAllowed = 'move'
                                }}
                                onClick={() => props.onOpen(r.id)}
                              >
                                {r.icon ? (
                                  <span className="page-db__row-icon" aria-hidden="true">
                                    {rowIconNode(r.icon)}
                                  </span>
                                ) : null}
                                <span className="page-db__cal-item-title">{nameOf(r)}</span>
                                {!dense ? <span className="page-db__cal-badges">{renderBadges(r)}</span> : null}
                              </button>
                              {!locked && !dense ? (
                                <span
                                  className="page-db__cal-resize"
                                  role="slider"
                                  aria-label={`Resize end date for ${nameOf(r)}`}
                                  aria-valuenow={1}
                                  tabIndex={0}
                                  draggable
                                  data-resize-row={r.id}
                                  onDragStart={(e) => {
                                    e.stopPropagation()
                                    e.dataTransfer.setData('text/plain', r.id)
                                    e.dataTransfer.setData('application/x-cal-mode', 'resize-end')
                                    e.dataTransfer.effectAllowed = 'move'
                                  }}
                                />
                              ) : null}
                            </div>
                          )
                        })}
                        {rest > 0 ? (
                          <Popover
                            open={morePopoverDay === day}
                            onOpenChange={(open) => setMorePopoverDay(open ? day : null)}
                            label={`All items on ${day}`}
                            className="page-db__pop-card page-db__cal-more-pop"
                            trigger={({ toggle }) => (
                              <button
                                type="button"
                                className="page-db__cal-more"
                                aria-expanded={morePopoverDay === day}
                                onClick={toggle}
                              >
                                {`+${String(rest)} more`}
                              </button>
                            )}
                          >
                            <p className="page-db__pop-title">{day}</p>
                            <ul className="page-db__menu">
                              {allForDay.map((r) => (
                                <li key={r.id}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMorePopoverDay(null)
                                      props.onOpen(r.id)
                                    }}
                                  >
                                    {r.icon ? (
                                      <span className="page-db__row-icon" aria-hidden="true">
                                        {rowIconNode(r.icon)}
                                      </span>
                                    ) : null}
                                    {nameOf(r)}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </Popover>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {undated.length ? (
        <details className="page-db__cal-undated">
          <summary>No date ({undated.length})</summary>
          {undated.map((r) => (
            <div key={r.id} className="page-db__cal-undated-row">
              <button type="button" className="page-db__link-btn" onClick={() => props.onOpen(r.id)}>
                {nameOf(r)}
              </button>
              {locked ? null : (
                <DateInput
                  aria-label={`Set date for ${nameOf(r)}`}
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
