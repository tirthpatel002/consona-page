import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DateValue } from '../types'
import { dayAnchor } from '../query'
import { isoDay, monthDays, moveDate, openingMonth, rowsByDay, shiftMonth, weekDays } from './calendarModel'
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

/** The month a calendar opens on: `iso` read in the reader's own time zone. */
function cursorFor(iso: string, timeZone?: string) {
  const opened = dayAnchor(Date.parse(`${iso}T00:00:00Z`), timeZone)
  const d = new Date(opened)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: isoDay(opened) }
}

export function CalendarView(props: ViewBodyProps) {
  const { view, schema, rows, locked, now, timeZone } = props
  const dateProps = schema.properties.filter((p) => p.type === 'date')
  const chosen = typeof view.options['dateProperty'] === 'string' ? view.options['dateProperty'] : ''
  const dateProp = dateProps.find((p) => p.id === chosen) ?? dateProps[0]
  const mode = view.options['mode'] === 'week' ? 'week' : 'month'
  const weekStart = view.options['weekStart'] === 1 ? 1 : 0
  const anchor = dayAnchor(now, timeZone)
  const today = isoDay(anchor)
  // A database whose dates are all in the future should not open on an empty month.
  const rowDays = dateProp ? rows.map((r) => (r.values[dateProp.id] as DateValue | undefined)?.start ?? '') : []
  // Rows can arrive after the view mounts (a database still loading, or a schema that lands a
  // render late), so the month the calendar opens on follows the data until the reader navigates.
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
  const gridRef = useRef<HTMLDivElement | null>(null)
  const [rooms, setRooms] = useState<Record<string, number>>({})
  // A phone month cell is about 45px wide: too narrow for a title, wide enough for a count. The cell's own width
  // decides, not a media query, so a narrow block on a wide screen behaves the same as a phone.
  const [dense, setDense] = useState(false)
  // A day shows as many records as its cell holds and counts the rest: a cell that ran out of room used to drop
  // them with nothing said. The pitch comes from CSS, so the same arithmetic holds for a chip and for a dot.
  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid) return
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
        // Before layout there is no height to work from: show every record rather than none.
        if (!cell.clientHeight) {
          next[key] = total
          continue
        }
        let cap = Math.max(0, Math.floor(avail / pitch))
        // The count takes a row of its own, so a day that has one shows one fewer record.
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
  }, [mode, cursor.year, cursor.month, cursor.day, weekStart, dateProp?.id, rows])
  const title = props.columns.find((c) => c.property.type === 'title')?.property

  if (!dateProp) return <p className="page-db__muted">Add a date property to use the calendar.</p>
  const days = mode === 'week' ? weekDays(cursor.day, weekStart) : monthDays(cursor.year, cursor.month, weekStart)
  const byDay = rowsByDay(rows, dateProp.id, new Set(days))
  const undated = rows.filter((r) => r.values[dateProp.id] === undefined)
  const label =
    mode === 'week' ? `${days[0] ?? ''} to ${days[6] ?? ''}` : `${MONTHS[cursor.month] ?? ''} ${String(cursor.year)}`
  const go = (by: number) => {
    navigated.current = true
    if (mode === 'week') {
      const d = Date.parse(`${cursor.day}T00:00:00Z`) + by * 7 * 86_400_000
      const date = new Date(d)
      setCursor({ year: date.getUTCFullYear(), month: date.getUTCMonth(), day: isoDay(d) })
    } else {
      const next = shiftMonth(cursor.year, cursor.month, by)
      setCursor({ ...next, day: isoDay(Date.UTC(next.year, next.month, 1)) })
    }
  }
  const setMode = (next: 'month' | 'week') => {
    navigated.current = true
    props.onViewOptions?.({ ...view.options, mode: next })
  }
  const dropOn = (rowId: string, day: string) => {
    if (locked) return
    const row = rows.find((r) => r.id === rowId)
    if (!row) return
    props.onCell(rowId, dateProp, moveDate(row.values[dateProp.id] as DateValue | undefined, day))
  }
  const name = (id: string) => String(rows.find((r) => r.id === id)?.values[title?.id ?? ''] ?? '') || 'Untitled'
  const ordered = weekStart === 1 ? [...WEEKDAYS.slice(1), 'Sun'] : WEEKDAYS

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
          {(['month', 'week'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`page-db__btn${mode === m ? ' is-active' : ''}`}
              aria-pressed={mode === m}
              disabled={locked}
              onClick={() => setMode(m)}
            >
              {m === 'month' ? 'Month' : 'Week'}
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
      <div className={`page-db__cal-grid${dense ? ' is-dense' : ''}`} role="grid" aria-label={label} ref={gridRef}>
        {ordered.map((d) => (
          <div key={d} className="page-db__cal-dow" role="columnheader">
            {d}
          </div>
        ))}
        {days.map((day) => {
          const inMonth = mode === 'week' || Number(day.slice(5, 7)) - 1 === cursor.month
          const list = byDay.get(day) ?? []
          const room = rooms[day] ?? list.length
          return (
            <div
              key={day}
              role="gridcell"
              data-day={day}
              className={`page-db__cal-day${inMonth ? '' : ' is-outside'}${day === today ? ' is-today' : ''}${over === day ? ' is-over' : ''}`}
              data-count={list.length}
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
                if (id) dropOn(id, day)
              }}
            >
              <div className="page-db__cal-num">
                <span>{Number(day.slice(8, 10))}</span>
                {/* A dot per record says a day has something in it and nothing else. At this width the day
                    carries its count, so the reader knows how much without opening it. */}
                {dense && list.length > 0 ? (
                  <span className="page-db__cal-count" aria-label={`${String(list.length)} on this day`}>
                    {list.length}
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
              {(() => {
                const shown = list.slice(0, room)
                const rest = list.length - shown.length
                return (
                  <>
                    {shown.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className="page-db__cal-item"
                        draggable={!locked}
                        data-row={r.id}
                        title={name(r.id)}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', r.id)
                          e.dataTransfer.effectAllowed = 'move'
                        }}
                        onClick={() => props.onOpen(r.id)}
                      >
                        {name(r.id)}
                      </button>
                    ))}
                    {rest > 0 ? (
                      <span
                        className="page-db__cal-more"
                        title={list
                          .slice(shown.length)
                          .map((r) => name(r.id))
                          .join(', ')}
                      >
                        {`+${String(rest)}`}
                      </span>
                    ) : null}
                  </>
                )
              })()}
            </div>
          )
        })}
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
