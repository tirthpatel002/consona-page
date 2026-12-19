import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Link2 } from 'lucide-react'
import type { DatabaseStep } from '../engine'
import type { DateValue, Property, StoredRow } from '../types'
import { CellDisplay } from './cells'
import { DateInput } from './dateInput'
import {
  CHIP_ACCENT_HEX,
  GANTT_ROW_HEIGHT,
  GANTT_ROW_OVERSCAN,
  addDays,
  applyDragDelta,
  applyLiveDragLayout,
  autoScrollNearEdges,
  barRectFromLayout,
  barsNearEdgeSpan,
  buildColumns,
  clientToTimelinePoint,
  columnWindow,
  defaultCellWidth,
  dependencyCubicPath,
  dependencyTipStroke,
  diffCalendarDays,
  diffCellUnits,
  fitCellWidth,
  formatGanttDateTime,
  isNearScrollerEdge,
  layoutBar,
  nowLinePx,
  outlinedDependencyArrowPath,
  parentBandsFromColumns,
  parentBandsInWindow,
  prefersReducedMotion,
  pxToTime,
  rangeFromColumns,
  resolveBarInk,
  rowWindow,
  segmentDependencyStroke,
  shiftDependentRows,
  snapToUnit,
  softBarFill,
  softBarInk,
  startOfDay,
  timelineWidth,
  toLocalIsoDate,
  toMs,
  type DependencyShiftMode,
  type GanttBarLayout,
  type GanttBarRect,
  type GanttDependencyLinkSession,
  type GanttDependencySide,
  type GanttDragSession,
  type GanttDragType,
  type GanttViewRange,
  type ShiftRowSpan,
} from './gantt'
import { useDatabaseHost } from './host'
import { colorsFor } from './model'
import { rowIconNode } from './rowIcon'
import { Select } from './select'
import { ZOOMS, barColour, dayOf, dragBar, isoOfDay, withBounds, zoomOf } from './timelineModel'
import type { ViewBodyProps } from './views'

const ROW_H = GANTT_ROW_HEIGHT
const BAR_H = 26
const HEADER_H = 44
const CREATE_STRIP_H = 34

interface TimelineEntry {
  readonly kind: 'row'
  readonly row: StoredRow
  readonly id: string
  readonly startDay: number
  readonly endDay: number
  readonly startMs: number
  readonly endMs: number
  readonly exclusiveEndMs: number
  readonly milestone: boolean
  readonly colorName: string | null
  readonly accentHex: string
}

interface TimelineGroupHeader {
  readonly kind: 'group'
  readonly key: string
  readonly label: string
  readonly count: number
  readonly collapsed: boolean
}

type FlatTimelineItem = TimelineEntry | TimelineGroupHeader

function shiftModeOf(value: unknown): DependencyShiftMode {
  if (value === 'shift_overlap' || value === 'maintain_gap') return value
  return 'none'
}

function readRowSpan(
  row: StoredRow,
  dateProp: Property,
  endDateProp: Property | undefined,
): { readonly startDay: number; readonly endDay: number } | null {
  const startVal = row.values[dateProp.id] as DateValue | undefined
  if (!startVal?.start) return null
  const startDay = dayOf(startVal.start)
  if (!Number.isFinite(startDay)) return null
  const endVal = endDateProp ? (row.values[endDateProp.id] as DateValue | undefined) : undefined
  const rawEndIso = endVal?.end ?? endVal?.start ?? startVal.end ?? startVal.start
  const endDay = Math.max(startDay, dayOf(rawEndIso))
  return { startDay, endDay }
}

function buildRowDateUpdate(
  row: StoredRow,
  dateProp: Property,
  endDateProp: Property | undefined,
  startDay: number,
  endDay: number,
): Record<string, unknown> {
  const safeEnd = Math.max(startDay, endDay)
  if (endDateProp) {
    return {
      [dateProp.id]: withBounds(row.values[dateProp.id] as DateValue | undefined, startDay, startDay),
      [endDateProp.id]: withBounds(row.values[endDateProp.id] as DateValue | undefined, safeEnd, safeEnd),
    }
  }
  return {
    [dateProp.id]: withBounds(row.values[dateProp.id] as DateValue | undefined, startDay, safeEnd),
  }
}

export function TimelineView(props: ViewBodyProps) {
  const host = useDatabaseHost()
  const { view, schema, rows, groups, locked, now } = props
  const dateProps = schema.properties.filter((p) => p.type === 'date')
  const chosenStart = typeof view.options['dateProperty'] === 'string' ? view.options['dateProperty'] : ''
  const dateProp = dateProps.find((p) => p.id === chosenStart) ?? dateProps[0]
  const chosenEnd = typeof view.options['endDateProperty'] === 'string' ? view.options['endDateProperty'] : ''
  const endDateProp = chosenEnd && chosenEnd !== dateProp?.id ? dateProps.find((p) => p.id === chosenEnd) : undefined

  const colourProps = schema.properties.filter((p) => p.type === 'select' || p.type === 'status')
  const colourBy = typeof view.options['colourBy'] === 'string' ? view.options['colourBy'] : ''
  const colourProp = colourProps.find((p) => p.id === colourBy)

  const relationProps = props.columns
    .map((c) => c.source ?? c.property)
    .filter((p): p is Property => p.type === 'relation')
  const depId = typeof view.options['dependencies'] === 'string' ? view.options['dependencies'] : ''
  const depProp = relationProps.find((p) => p.id === depId)

  const shiftMode = shiftModeOf(view.options['dependencyShift'])
  const avoidWeekends = view.options['avoidWeekends'] === true
  const zoom: GanttViewRange = zoomOf(view.options['zoom'])
  const titleProp = props.columns.find((c) => c.property.type === 'title')?.property

  const [showNames, setShowNames] = useState(true)
  const [showExtraCols, setShowExtraCols] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(() => new Set())
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [drag, setDrag] = useState<GanttDragSession | null>(null)
  const [depLink, setDepLink] = useState<GanttDependencyLinkSession | null>(null)
  const [createHoverDay, setCreateHoverDay] = useState<number | null>(null)
  const [createDrag, setCreateDrag] = useState<{ readonly anchorDay: number; readonly currentDay: number } | null>(null)
  const [scrollLeft, setScrollLeft] = useState(0)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewWidth, setViewWidth] = useState(0)
  const [bodyHeight, setBodyHeight] = useState(520)
  const [elapsedMs, setElapsedMs] = useState(0)
  const liveNowMs = now + elapsedMs

  const scrollRef = useRef<HTMLDivElement | null>(null)
  const pointerRef = useRef<{ x: number; y: number } | null>(null)
  const rafRef = useRef(0)
  const positioned = useRef<string | null>(null)
  const dragRef = useRef<GanttDragSession | null>(null)
  const depLinkRef = useRef<GanttDependencyLinkSession | null>(null)

  useEffect(() => {
    dragRef.current = drag
  }, [drag])

  useEffect(() => {
    depLinkRef.current = depLink
  }, [depLink])

  // Live 60s-ticking clock for the Now line.
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedMs((prev) => prev + 60_000)
    }, 60_000)
    return () => window.clearInterval(id)
  }, [])

  // Extra visible columns for the collapsible left rail table (up to 2 non-title, non-date columns).
  const railExtraCols = props.columns
    .filter(
      (c) =>
        c.visible && c.property.type !== 'title' && c.property.id !== dateProp?.id && c.property.id !== endDateProp?.id,
    )
    .slice(0, 2)

  const nameOf = (row: StoredRow) => String(row.values[titleProp?.id ?? ''] ?? '') || 'Untitled'

  const entriesById = new Map<string, TimelineEntry>()
  if (dateProp) {
    for (const row of rows) {
      const span = readRowSpan(row, dateProp, endDateProp)
      if (!span) continue
      const startMs = toMs(isoOfDay(span.startDay))
      const endMs = toMs(isoOfDay(span.endDay))
      const exclusiveEndMs = addDays(new Date(endMs), 1).getTime()
      const colorName = colourBy ? barColour(schema, colourBy, row.values) : null
      const accentHex = (colorName ? CHIP_ACCENT_HEX[colorName] : undefined) ?? '#4f46e5'
      entriesById.set(row.id, {
        kind: 'row',
        row,
        id: row.id,
        startDay: span.startDay,
        endDay: span.endDay,
        startMs,
        endMs,
        exclusiveEndMs,
        milestone: span.startDay === span.endDay,
        colorName,
        accentHex,
      })
    }
  }

  const datedEntries = [...entriesById.values()]
  const undatedRows = rows.filter((r) => !entriesById.has(r.id))

  // Build flat display list supporting optional swimlane groups.
  const flatItems: readonly FlatTimelineItem[] = (() => {
    if (!groups || groups.length === 0) return datedEntries
    const out: FlatTimelineItem[] = []
    for (const g of groups) {
      const groupEntries = g.rows.map((r) => entriesById.get(r.id)).filter((e): e is TimelineEntry => e !== undefined)
      const collapsed = collapsedGroups.has(g.key)
      out.push({
        kind: 'group',
        key: g.key,
        label: g.label || 'No value',
        count: groupEntries.length,
        collapsed,
      })
      if (!collapsed) out.push(...groupEntries)
    }
    return out
  })()

  const entryRowIndex = new Map<string, number>()
  flatItems.forEach((item, i) => {
    if (item.kind === 'row') entryRowIndex.set(item.id, i)
  })

  let coverStartMs = Infinity
  let coverEndMs = -Infinity
  for (const e of datedEntries) {
    if (e.startMs < coverStartMs) coverStartMs = e.startMs
    if (e.exclusiveEndMs > coverEndMs) coverEndMs = e.exclusiveEndMs
  }
  const hasCover = Number.isFinite(coverStartMs) && Number.isFinite(coverEndMs)

  const columns = buildColumns(zoom, {
    anchor: new Date(now),
    now: new Date(liveNowMs),
    ...(hasCover ? { coverStartMs, coverEndMs } : {}),
  })

  const cellWidth = zoom === 'fit' ? fitCellWidth(columns.length, viewWidth) : defaultCellWidth(zoom)

  const totalWidth = timelineWidth(columns.length, cellWidth)
  const effectiveScrollLeft = Math.min(scrollLeft, Math.max(0, totalWidth - viewWidth))
  const { startMs: rangeStartMs } = rangeFromColumns(columns)
  const parentBands = parentBandsFromColumns(columns, cellWidth)

  // 2D virtualization windows.
  const colWin = columnWindow(effectiveScrollLeft, viewWidth, cellWidth, columns.length)
  const visibleColumns = columns.slice(colWin.startIndex, colWin.endIndex)
  const visibleBands = parentBandsInWindow(parentBands, colWin.offsetPx, Math.max(1, visibleColumns.length * cellWidth))

  const rowWin = rowWindow(scrollTop, bodyHeight, flatItems.length, ROW_H, GANTT_ROW_OVERSCAN)
  const visibleItems = flatItems.slice(rowWin.startIndex, rowWin.endIndex).map((item, idx) => ({
    item,
    index: rowWin.startIndex + idx,
  }))

  const totalBodyHeight = flatItems.length * ROW_H

  // Measure scroller viewport cleanly.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => {
      setViewWidth(el.clientWidth)
      setBodyHeight(Math.max(240, el.clientHeight - HEADER_H))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [showNames, showExtraCols])

  // Position scrollLeft once per view mount onto the earliest item (or today when empty).
  const initialAnchorMs = hasCover ? coverStartMs : now
  useEffect(() => {
    const el = scrollRef.current
    if (!el || positioned.current === view.id) return
    positioned.current = view.id
    const targetPx = Math.max(0, Math.round(nowLinePx(initialAnchorMs, rangeStartMs, cellWidth, zoom) - 24))
    el.scrollLeft = targetPx
  }, [view.id, initialAnchorMs, rangeStartMs, cellWidth, zoom])

  // Clamp DOM scrollLeft when zooming out shrinks totalWidth below the previous scroll offset.
  useEffect(() => {
    const el = scrollRef.current
    const maxScroll = Math.max(0, totalWidth - viewWidth)
    if (el && el.scrollLeft > maxScroll) {
      el.scrollLeft = maxScroll
    }
  }, [totalWidth, viewWidth])

  // Escape cancels active drag or dependency link gesture.
  useEffect(() => {
    if (!drag && !depLink && !createDrag) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrag(null)
        setDepLink(null)
        setCreateDrag(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drag, depLink, createDrag])

  const commitRowUpdate = (rowId: string, values: Readonly<Record<string, unknown>>) => {
    if (locked) return
    if (props.onEdit) {
      props.onEdit([{ op: 'updateRow', id: rowId, values }])
      return
    }
    for (const [propId, val] of Object.entries(values)) {
      const prop = schema.properties.find((p) => p.id === propId)
      if (prop) props.onCell(rowId, prop, val)
    }
  }

  const commitBarWithCascade = (entry: TimelineEntry, nextStartDay: number, nextEndDay: number) => {
    if (locked || !dateProp) return
    const safeEnd = Math.max(nextStartDay, nextEndDay)
    const steps: DatabaseStep[] = [
      {
        op: 'updateRow',
        id: entry.id,
        values: buildRowDateUpdate(entry.row, dateProp, endDateProp, nextStartDay, safeEnd),
      },
    ]
    if (depProp && shiftMode !== 'none') {
      const spans: ShiftRowSpan[] = datedEntries.map((e) => {
        const rawDeps = props.stored?.get(e.id)?.values[depProp.id] ?? e.row.values[depProp.id]
        const dependsOn = Array.isArray(rawDeps) ? rawDeps.filter((v): v is string => typeof v === 'string') : []
        return { id: e.id, startMs: e.startMs, endMs: e.exclusiveEndMs, dependsOn }
      })
      const nextStartMs = toMs(isoOfDay(nextStartDay))
      const nextExclusiveEndMs = addDays(new Date(toMs(isoOfDay(safeEnd))), 1).getTime()
      const shifted = shiftDependentRows(
        spans,
        entry.id,
        entry.startMs,
        entry.exclusiveEndMs,
        nextStartMs,
        nextExclusiveEndMs,
        { mode: shiftMode, avoidWeekends },
      )
      for (const s of shifted) {
        const depEntry = entriesById.get(s.id)
        if (!depEntry) continue
        const sStartDay = dayOf(toLocalIsoDate(new Date(s.startMs)))
        const sDurationDays = Math.max(0, Math.round(diffCalendarDays(s.startMs, s.endMs)) - 1)
        steps.push({
          op: 'updateRow',
          id: s.id,
          values: buildRowDateUpdate(depEntry.row, dateProp, endDateProp, sStartDay, sStartDay + sDurationDays),
        })
      }
    }
    if (props.onEdit) {
      props.onEdit(steps)
    } else {
      for (const step of steps) {
        if (step.op === 'updateRow') commitRowUpdate(step.id, step.values)
      }
    }
  }

  const toggleDependency = (fromId: string, toId: string) => {
    if (locked || !depProp || fromId === toId) return
    const targetRow = props.stored?.get(toId) ?? rows.find((r) => r.id === toId)
    if (!targetRow) return
    const existing = Array.isArray(targetRow.values[depProp.id])
      ? (targetRow.values[depProp.id] as readonly string[])
      : []
    const next = existing.includes(fromId) ? existing.filter((id) => id !== fromId) : [...existing, fromId]
    props.onCell(toId, depProp, next)
  }

  // Compute layouts for all dated entries (incorporating any live drag session).
  const layoutsById = new Map<string, GanttBarLayout>()
  for (const entry of datedEntries) {
    const base = layoutBar(entry.startMs, entry.exclusiveEndMs, rangeStartMs, cellWidth, zoom)
    const live = applyLiveDragLayout(base, entry.id, drag, rangeStartMs, cellWidth, zoom)
    layoutsById.set(entry.id, live)
  }

  // Build dependency edges + bar rects for contrast stroke segmentation.
  const depEdges: {
    readonly fromId: string
    readonly toId: string
    readonly conflict: boolean
  }[] = []
  if (depProp) {
    for (const entry of datedEntries) {
      const raw = props.stored?.get(entry.id)?.values[depProp.id] ?? entry.row.values[depProp.id]
      if (!Array.isArray(raw)) continue
      for (const predId of raw) {
        if (typeof predId !== 'string' || predId === entry.id) continue
        const pred = entriesById.get(predId)
        if (!pred) continue
        if (!entryRowIndex.has(predId) || !entryRowIndex.has(entry.id)) continue
        const predLayout = layoutsById.get(predId)
        const targetLayout = layoutsById.get(entry.id)
        const conflict =
          predLayout && targetLayout ? targetLayout.startMs < predLayout.endMs : entry.startDay <= pred.endDay
        depEdges.push({ fromId: predId, toId: entry.id, conflict })
      }
    }
  }

  const barRects: GanttBarRect[] = []
  for (const entry of datedEntries) {
    const idx = entryRowIndex.get(entry.id)
    const layout = layoutsById.get(entry.id)
    if (idx === undefined || !layout) continue
    barRects.push(
      barRectFromLayout(entry.id, layout, idx, ROW_H, BAR_H, {
        fill: entry.accentHex,
        ink: resolveBarInk(entry.accentHex),
      }),
    )
  }

  // rAF edge autoscroll loop while dragging a bar or dependency rubber-band.
  const isDraggingBar = drag !== null
  const isDraggingDep = depLink !== null
  useEffect(() => {
    if (!isDraggingBar && !isDraggingDep) return
    let active = true
    const tick = () => {
      if (!active) return
      const scroller = scrollRef.current
      const pt = pointerRef.current
      if (scroller && pt && isNearScrollerEdge(scroller, pt.x, pt.y)) {
        const { scrolledX, scrolledY } = autoScrollNearEdges(scroller, pt.x, pt.y, {
          horizontal: true,
          vertical: isDraggingDep,
        })
        if (scrolledX !== 0) setScrollLeft(scroller.scrollLeft)
        if (scrolledY !== 0) setScrollTop(scroller.scrollTop)
        const curDrag = dragRef.current
        if (curDrag && scrolledX !== 0) {
          const dx = pt.x - curDrag.startClientX + (scroller.scrollLeft - curDrag.startScrollLeft)
          const res = applyDragDelta(curDrag, dx, cellWidth, zoom, totalWidth, rangeStartMs)
          setDrag((prev) => (prev ? { ...prev, left: res.left, width: res.width } : null))
        }
        const curDep = depLinkRef.current
        if (curDep && (scrolledX !== 0 || scrolledY !== 0)) {
          const local = clientToTimelinePoint(pt.x, pt.y, scroller, 0)
          setDepLink((prev) => (prev ? { ...prev, x: local.x, y: local.y - HEADER_H } : null))
        }
      }
      rafRef.current = window.requestAnimationFrame(tick)
    }
    rafRef.current = window.requestAnimationFrame(tick)
    return () => {
      active = false
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
    }
  }, [isDraggingBar, isDraggingDep, cellWidth, zoom, totalWidth, rangeStartMs])

  if (!dateProp) return <p className="page-db__muted">Add a date property to use the timeline.</p>

  // Host override slot (e.g. @consona/interface-gantt via createInterfaceGanttRenderer).
  if (host?.renderTimeline) {
    const slotRows = depProp
      ? rows.map((r) => {
          const storedRow = props.stored?.get(r.id)
          if (!storedRow || storedRow.values[depProp.id] === undefined) return r
          return { ...r, values: { ...r.values, [depProp.id]: storedRow.values[depProp.id] } }
        })
      : rows
    return (
      <div className="page-db__timeline page-db__timeline--host" data-zoom={zoom}>
        {host.renderTimeline({
          rows: slotRows,
          schema,
          view,
          dateProperty: dateProp,
          ...(endDateProp ? { endDateProperty: endDateProp } : {}),
          ...(colourProp ? { colorProperty: colourProp } : {}),
          ...(depProp ? { dependencyProperty: depProp } : {}),
          onOpen: props.onOpen,
          onUpdateRow: commitRowUpdate,
          ...(props.onAddRowValues ? { onAddRow: props.onAddRowValues } : {}),
          locked,
        })}
      </div>
    )
  }

  const scrollToPx = (leftPx: number) => {
    const el = scrollRef.current
    if (!el) return
    const target = Math.max(0, Math.round(leftPx))
    if (typeof el.scrollTo === 'function' && !prefersReducedMotion()) {
      el.scrollTo({ left: target, behavior: 'smooth' })
    } else {
      el.scrollLeft = target
    }
    setScrollLeft(target)
  }

  const nowLeft = nowLinePx(liveNowMs, rangeStartMs, cellWidth, zoom)
  const todayInView =
    nowLeft >= effectiveScrollLeft - 1 && (viewWidth === 0 || nowLeft <= effectiveScrollLeft + viewWidth + 1)
  const jumpToToday = () => {
    const el = scrollRef.current
    const vw = el?.clientWidth ?? viewWidth
    scrollToPx(nowLeft - vw / 3)
  }

  const jumpToBar = (id: string) => {
    const layout = layoutsById.get(id)
    if (!layout) return
    const el = scrollRef.current
    const vw = el?.clientWidth ?? viewWidth
    scrollToPx(layout.left - Math.max(24, (vw - layout.width) / 2))
  }

  const beginDrag = (e: ReactPointerEvent, entry: TimelineEntry, type: GanttDragType) => {
    if (locked) return
    const layout = layoutsById.get(entry.id)
    const scroller = scrollRef.current
    if (!layout) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    pointerRef.current = { x: e.clientX, y: e.clientY }
    const origCells = Math.max(1 / 24, diffCellUnits(entry.startMs, entry.exclusiveEndMs, zoom))
    setDrag({
      itemId: entry.id,
      type,
      startClientX: e.clientX,
      startScrollLeft: scroller?.scrollLeft ?? 0,
      startLeft: layout.left,
      startWidth: layout.width,
      originalDurationMs: Math.max(1, entry.exclusiveEndMs - entry.startMs),
      originalDurationCells: origCells,
      left: layout.left,
      width: layout.width,
    })
  }

  const moveDrag = (e: ReactPointerEvent) => {
    if (!drag) return
    pointerRef.current = { x: e.clientX, y: e.clientY }
    const scroller = scrollRef.current
    const scrollDelta = (scroller?.scrollLeft ?? 0) - drag.startScrollLeft
    const dx = e.clientX - drag.startClientX + scrollDelta
    const res = applyDragDelta(drag, dx, cellWidth, zoom, totalWidth, rangeStartMs)
    setDrag((prev) => (prev ? { ...prev, left: res.left, width: res.width } : null))
  }

  const finishDrag = () => {
    if (!drag) return
    const session = drag
    setDrag(null)
    pointerRef.current = null
    const entry = entriesById.get(session.itemId)
    if (!entry) return
    const live = applyLiveDragLayout(
      layoutBar(entry.startMs, entry.exclusiveEndMs, rangeStartMs, cellWidth, zoom),
      entry.id,
      session,
      rangeStartMs,
      cellWidth,
      zoom,
    )
    const nextStartDay = dayOf(toLocalIsoDate(new Date(live.startMs)))
    const spanDays = Math.max(1, Math.round(diffCalendarDays(live.startMs, live.endMs)))
    const nextEndDay = nextStartDay + spanDays - 1
    if (nextStartDay === entry.startDay && nextEndDay === entry.endDay) return
    commitBarWithCascade(entry, nextStartDay, nextEndDay)
  }

  const nudgeBar = (e: ReactKeyboardEvent, entry: TimelineEntry, edge: 'move' | 'start' | 'end') => {
    if (locked) return
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (dir === 0) return
    e.preventDefault()
    e.stopPropagation()
    const step = dir * (e.shiftKey || e.altKey ? 7 : 1)
    const next = dragBar({ id: entry.id, start: entry.startDay, end: entry.endDay }, edge, step)
    commitBarWithCascade(entry, next.start, next.end)
  }

  const beginDepLink = (e: ReactPointerEvent, sourceId: string, side: GanttDependencySide) => {
    if (locked || !depProp) return
    const scroller = scrollRef.current
    if (!scroller) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    pointerRef.current = { x: e.clientX, y: e.clientY }
    const pt = clientToTimelinePoint(e.clientX, e.clientY, scroller, 0)
    setDepLink({ sourceId, side, x: pt.x, y: pt.y - HEADER_H })
  }

  const moveDepLink = (e: ReactPointerEvent) => {
    if (!depLink) return
    const scroller = scrollRef.current
    if (!scroller) return
    pointerRef.current = { x: e.clientX, y: e.clientY }
    const pt = clientToTimelinePoint(e.clientX, e.clientY, scroller, 0)
    setDepLink((prev) => (prev ? { ...prev, x: pt.x, y: pt.y - HEADER_H } : null))
  }

  const finishDepLink = (e: ReactPointerEvent) => {
    if (!depLink) return
    const session = depLink
    setDepLink(null)
    pointerRef.current = null
    // Hit-test target bar at pointer position.
    const scroller = scrollRef.current
    if (!scroller) return
    const pt = clientToTimelinePoint(e.clientX, e.clientY, scroller, 0)
    const yInBody = pt.y - HEADER_H
    const hitRect = barRects.find(
      (r) =>
        r.id !== session.sourceId &&
        pt.x >= r.left - 12 &&
        pt.x <= r.left + r.width + 12 &&
        yInBody >= r.top - 8 &&
        yInBody <= r.top + r.height + 8,
    )
    if (!hitRect) return
    if (session.side === 'end') toggleDependency(session.sourceId, hitRect.id)
    else toggleDependency(hitRect.id, session.sourceId)
  }

  const dayFromClientX = (clientX: number, target: HTMLElement): number => {
    const box = target.getBoundingClientRect()
    const x = Math.max(0, clientX - box.left)
    const ms = snapToUnit(pxToTime(x, rangeStartMs, cellWidth, zoom), zoom, 'floor')
    return dayOf(toLocalIsoDate(startOfDay(new Date(ms))))
  }

  const createRangeFromDays = (a: number, b: number) => {
    const startDay = Math.min(a, b)
    const endDay = Math.max(a, b)
    const startIso = isoOfDay(startDay)
    const endIso = isoOfDay(endDay)
    if (endDateProp) {
      props.onAddRowValues?.({
        [dateProp.id]: { start: startIso },
        [endDateProp.id]: { start: endIso },
      })
    } else {
      props.onAddRowValues?.({
        [dateProp.id]: endDay > startDay ? { start: startIso, end: endIso } : { start: startIso },
      })
    }
  }

  const longestName = datedEntries.reduce((n, e) => Math.max(n, nameOf(e.row).length), 0)
  const baseRailWidthPx = Math.min(220, Math.max(140, Math.round(longestName * 7.2 + 44)))
  const extraRailWidthPx = showExtraCols ? railExtraCols.length * 108 : 0
  const railWidthPx = baseRailWidthPx + extraRailWidthPx

  // Compute source point for live dependency rubber-band.
  const depRubber = (() => {
    if (!depLink) return null
    const srcLayout = layoutsById.get(depLink.sourceId)
    const srcIdx = entryRowIndex.get(depLink.sourceId)
    if (!srcLayout || srcIdx === undefined) return null
    const x1 = depLink.side === 'end' ? srcLayout.left + srcLayout.width : srcLayout.left
    const y1 = srcIdx * ROW_H + ROW_H / 2
    return { x1, y1, x2: depLink.x, y2: depLink.y }
  })()

  const trailingHeight = Math.max(0, totalBodyHeight - rowWin.offsetPx - visibleItems.length * ROW_H)

  return (
    <div className="page-db__timeline" data-zoom={zoom}>
      <div className="page-db__cal-head page-db__tl-toolbar">
        <button
          type="button"
          className="page-db__btn page-db__tl-colbtn"
          aria-pressed={showNames}
          aria-label={showNames ? 'Hide row names' : 'Show row names'}
          title={showNames ? 'Hide row names' : 'Show row names'}
          onClick={() => setShowNames((shown) => !shown)}
        >
          {showNames ? '«' : '»'}
        </button>
        {showNames && railExtraCols.length > 0 ? (
          <button
            type="button"
            className={`page-db__btn${showExtraCols ? ' is-active' : ''}`}
            aria-pressed={showExtraCols}
            onClick={() => setShowExtraCols((v) => !v)}
          >
            Table
          </button>
        ) : null}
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
        {dateProps.length > 1 ? (
          <Select
            aria-label="Timeline end date property"
            value={endDateProp?.id ?? ''}
            disabled={locked}
            onChange={(e) => props.onViewOptions?.({ ...view.options, endDateProperty: e.currentTarget.value })}
          >
            <option value="">Same date range</option>
            {dateProps
              .filter((p) => p.id !== dateProp.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  End: {p.name}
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
        {depProp ? (
          <>
            <Select
              aria-label="Dependency shift mode"
              value={shiftMode}
              disabled={locked}
              onChange={(e) => props.onViewOptions?.({ ...view.options, dependencyShift: e.currentTarget.value })}
            >
              <option value="none">Shift: Off</option>
              <option value="shift_overlap">Shift overlapping</option>
              <option value="maintain_gap">Maintain gap</option>
            </Select>
            {shiftMode !== 'none' ? (
              <label className="page-db__tl-check">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={avoidWeekends}
                  onChange={(e) => props.onViewOptions?.({ ...view.options, avoidWeekends: e.currentTarget.checked })}
                />
                <span>Avoid weekends</span>
              </label>
            ) : null}
          </>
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
          <div className="page-db__tl-names" style={{ width: railWidthPx }}>
            <div className="page-db__tl-names-head" style={{ height: HEADER_H }}>
              <span className="page-db__tl-rail-col-head page-db__tl-rail-col-head--title">
                {titleProp?.name ?? 'Name'}
              </span>
              {showExtraCols
                ? railExtraCols.map((c) => (
                    <span key={c.property.id} className="page-db__tl-rail-col-head">
                      {c.property.name}
                    </span>
                  ))
                : null}
            </div>
            <div
              className="page-db__tl-names-body"
              style={{ height: totalBodyHeight + (locked || !props.onAddRowValues ? 0 : CREATE_STRIP_H) }}
            >
              {rowWin.offsetPx > 0 ? <div aria-hidden="true" style={{ height: rowWin.offsetPx }} /> : null}
              {visibleItems.map(({ item }) => {
                if (item.kind === 'group') {
                  return (
                    <button
                      key={`g:${item.key}`}
                      type="button"
                      className="page-db__tl-group-head"
                      style={{ height: ROW_H }}
                      aria-expanded={!item.collapsed}
                      onClick={() => {
                        setCollapsedGroups((prev) => {
                          const next = new Set(prev)
                          if (next.has(item.key)) next.delete(item.key)
                          else next.add(item.key)
                          return next
                        })
                      }}
                    >
                      {item.collapsed ? (
                        <ChevronRight size={14} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={14} aria-hidden="true" />
                      )}
                      <span className="page-db__tl-group-title">{item.label}</span>
                      <span className="page-db__muted">{item.count}</span>
                    </button>
                  )
                }
                const layout = layoutsById.get(item.id)
                const offLeft =
                  layout !== undefined && viewWidth > 0 && layout.left + layout.width < effectiveScrollLeft + 2
                const offRight =
                  layout !== undefined && viewWidth > 0 && layout.left > effectiveScrollLeft + viewWidth - 2
                const titleText = nameOf(item.row)
                return (
                  <div
                    key={item.id}
                    className={`page-db__tl-rail-row${hoveredId === item.id ? ' is-hovered' : ''}`}
                    style={{ height: ROW_H }}
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
                  >
                    <div className="page-db__tl-rail-main">
                      {item.row.icon ? (
                        <span className="page-db__row-icon" aria-hidden="true">
                          {rowIconNode(item.row.icon)}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className="page-db__tl-name"
                        title={titleText}
                        onClick={() => props.onOpen(item.id)}
                      >
                        {titleText}
                      </button>
                      {offLeft ? (
                        <button
                          type="button"
                          className="page-db__tl-rail-jump"
                          aria-label={`Scroll to ${titleText} earlier`}
                          title="Scroll bar into view"
                          onClick={() => jumpToBar(item.id)}
                        >
                          ‹
                        </button>
                      ) : offRight ? (
                        <button
                          type="button"
                          className="page-db__tl-rail-jump"
                          aria-label={`Scroll to ${titleText} later`}
                          title="Scroll bar into view"
                          onClick={() => jumpToBar(item.id)}
                        >
                          ›
                        </button>
                      ) : null}
                    </div>
                    {showExtraCols
                      ? railExtraCols.map((c) => (
                          <span key={c.property.id} className="page-db__tl-rail-cell">
                            <CellDisplay property={c.property} row={item.row} />
                          </span>
                        ))
                      : null}
                  </div>
                )
              })}
              {trailingHeight > 0 ? <div aria-hidden="true" style={{ height: trailingHeight }} /> : null}
            </div>
          </div>
        ) : null}

        <div
          className="page-db__tl-scroll"
          ref={scrollRef}
          onScroll={(e) => {
            setScrollLeft(e.currentTarget.scrollLeft)
            setScrollTop(e.currentTarget.scrollTop)
          }}
        >
          <div className="page-db__tl-canvas" style={{ width: totalWidth }}>
            <div className="page-db__tl-axis" style={{ height: HEADER_H }}>
              <div className="page-db__tl-bands">
                {visibleBands.map((band) => (
                  <span key={band.key} className="page-db__tl-band" style={{ left: band.left, width: band.width }}>
                    {band.width >= 48 ? band.label : null}
                  </span>
                ))}
              </div>
              <div className="page-db__tl-ticks">
                {visibleColumns.map((col, offset) => {
                  const colIndex = colWin.startIndex + offset
                  const showLabel = cellWidth >= 24 || colIndex % Math.ceil(28 / Math.max(4, cellWidth)) === 0
                  return (
                    <span
                      key={col.start.getTime()}
                      className={`page-db__tl-tick${col.isToday ? ' is-today' : ''}${col.parentLabel ? ' is-major' : ''}`}
                      style={{ left: colIndex * cellWidth, width: cellWidth }}
                    >
                      {showLabel ? col.label : ''}
                    </span>
                  )
                })}
              </div>
              {nowLeft < effectiveScrollLeft - 1 ? (
                <button
                  type="button"
                  className="page-db__tl-today-edge"
                  style={{ left: effectiveScrollLeft + 6 }}
                  onClick={jumpToToday}
                >
                  ← Today
                </button>
              ) : null}
              {viewWidth > 0 && nowLeft > effectiveScrollLeft + viewWidth ? (
                <button
                  type="button"
                  className="page-db__tl-today-edge"
                  style={{ left: Math.max(effectiveScrollLeft + 6, effectiveScrollLeft + viewWidth - 68) }}
                  onClick={jumpToToday}
                >
                  Today →
                </button>
              ) : null}
            </div>

            <div className="page-db__tl-body" style={{ height: totalBodyHeight }}>
              {/* Virtualized vertical gridlines & today/weekend column highlights */}
              {visibleColumns.map((col, offset) => {
                const colIndex = colWin.startIndex + offset
                const left = colIndex * cellWidth
                const isMajor = Boolean(col.parentLabel) || (cellWidth < 18 && col.start.getDay() === 1)
                if (cellWidth < 18 && !isMajor && !col.isToday) return null
                const shadeWeekend = col.isWeekend && cellWidth >= 18
                return (
                  <span
                    key={`grid-${String(col.start.getTime())}`}
                    className={`page-db__tl-gridline${isMajor ? ' is-major' : ''}${col.isToday ? ' is-today-col' : ''}${shadeWeekend ? ' is-weekend-col' : ''}`}
                    style={{ left, width: col.isToday || shadeWeekend ? cellWidth : 1 }}
                    aria-hidden="true"
                  />
                )
              })}

              {/* Live Now Line */}
              <div className="page-db__tl-today" style={{ left: nowLeft }} aria-hidden="true">
                <span className="page-db__tl-now-dot" />
                {todayInView ? <span className="page-db__tl-today-chip">Today</span> : null}
              </div>

              {/* Dependency SVG layer with bar-crossing contrast stroke segmentation */}
              {depEdges.length > 0 || depRubber ? (
                <svg
                  className="page-db__tl-links"
                  width={totalWidth}
                  height={Math.max(ROW_H, totalBodyHeight)}
                  aria-hidden="true"
                >
                  {depEdges.map((edge) => {
                    const fromLayout = layoutsById.get(edge.fromId)
                    const toLayout = layoutsById.get(edge.toId)
                    const fromIdx = entryRowIndex.get(edge.fromId)
                    const toIdx = entryRowIndex.get(edge.toId)
                    if (!fromLayout || !toLayout || fromIdx === undefined || toIdx === undefined) return null
                    const x1 = fromLayout.left + fromLayout.width
                    const y1 = fromIdx * ROW_H + ROW_H / 2
                    const x2 = toLayout.left
                    const y2 = toIdx * ROW_H + ROW_H / 2
                    const near = barsNearEdgeSpan(barRects, x1, x2)
                    const segments = segmentDependencyStroke(x1, y1, x2, y2, near, {
                      ignoreIds: [edge.fromId, edge.toId],
                    })
                    const arrowD = outlinedDependencyArrowPath(x1, y1, x2, y2, 8)
                    const defaultStroke = edge.conflict ? 'var(--page-danger, #dc2626)' : 'var(--page-muted-fg)'
                    const tipStroke = edge.conflict
                      ? 'var(--page-danger, #dc2626)'
                      : dependencyTipStroke(x2, y2, near, defaultStroke)
                    return (
                      <g
                        key={`${edge.fromId}>${edge.toId}`}
                        className={edge.conflict ? 'page-db__tl-dep is-conflict' : 'page-db__tl-dep'}
                        data-from={edge.fromId}
                        data-to={edge.toId}
                      >
                        {segments.map((seg, si) => (
                          <path
                            key={si}
                            className={`page-db__tl-link${edge.conflict ? ' is-conflict' : ''}${seg.crossing ? ' is-crossing' : ''}`}
                            d={seg.d}
                            style={
                              seg.crossing && seg.crossingInk && !edge.conflict
                                ? { stroke: seg.crossingInk }
                                : undefined
                            }
                          />
                        ))}
                        <path
                          className={`page-db__tl-link-arrow${edge.conflict ? ' is-conflict' : ''}`}
                          d={arrowD}
                          style={{ stroke: tipStroke }}
                        />
                      </g>
                    )
                  })}
                  {depRubber ? (
                    <path
                      className="page-db__tl-link page-db__tl-link--rubber"
                      d={dependencyCubicPath(depRubber.x1, depRubber.y1, depRubber.x2, depRubber.y2)}
                    />
                  ) : null}
                </svg>
              ) : null}

              {/* Virtualized rows */}
              {rowWin.offsetPx > 0 ? <div aria-hidden="true" style={{ height: rowWin.offsetPx }} /> : null}
              {visibleItems.map(({ item }) => {
                if (item.kind === 'group') {
                  return (
                    <div key={`gb:${item.key}`} className="page-db__tl-group-band" style={{ height: ROW_H }}>
                      {!showNames ? (
                        <span className="page-db__tl-group-band-label" style={{ left: effectiveScrollLeft + 8 }}>
                          {item.label} <span className="page-db__muted">{item.count}</span>
                        </span>
                      ) : null}
                    </div>
                  )
                }

                const layout = layoutsById.get(item.id)
                if (!layout) return null
                const titleText = nameOf(item.row)
                const isDragging = drag?.itemId === item.id
                const isHovered = hoveredId === item.id
                const liveStartDay = dayOf(toLocalIsoDate(new Date(layout.startMs)))
                const liveSpanDays = Math.max(1, Math.round(diffCalendarDays(layout.startMs, layout.endMs)))
                const liveEndDay = liveStartDay + liveSpanDays - 1
                const isSingle = liveStartDay === liveEndDay
                const barStyle: CSSProperties = isSingle
                  ? { left: layout.left, width: Math.max(layout.width, 20) }
                  : ({
                      left: layout.left,
                      width: layout.width,
                      background: softBarFill(item.accentHex, 24),
                      color: softBarInk(item.accentHex),
                      borderColor: `color-mix(in oklab, ${item.accentHex} 48%, transparent)`,
                      '--tl-accent': item.accentHex,
                    } as CSSProperties)

                const offLeft = !showNames && viewWidth > 0 && layout.left + layout.width < effectiveScrollLeft + 4
                const offRight = !showNames && viewWidth > 0 && layout.left > effectiveScrollLeft + viewWidth - 4
                const condColors = colorsFor(schema, view, item.row, now)

                return (
                  <div
                    key={item.id}
                    className={`page-db__tl-row${isHovered ? ' is-hovered' : ''}${
                      condColors.row ? ` page-db__tint--${condColors.row}` : ''
                    }${condColors.rowText ? ` page-db__text--${condColors.rowText}` : ''}`}
                    data-row={item.id}
                    style={{ height: ROW_H }}
                    onMouseEnter={() => setHoveredId(item.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
                  >
                    {offLeft ? (
                      <button
                        type="button"
                        className="page-db__tl-edge-chip is-left"
                        style={{ left: effectiveScrollLeft + 8 }}
                        onClick={() => jumpToBar(item.id)}
                      >
                        <ChevronLeft size={12} aria-hidden="true" />
                        <span>{titleText}</span>
                      </button>
                    ) : null}
                    {offRight ? (
                      <button
                        type="button"
                        className="page-db__tl-edge-chip is-right"
                        style={{ left: Math.max(effectiveScrollLeft + 8, effectiveScrollLeft + viewWidth - 148) }}
                        onClick={() => jumpToBar(item.id)}
                      >
                        <span>{titleText}</span>
                        <ChevronRight size={12} aria-hidden="true" />
                      </button>
                    ) : null}

                    <div
                      className={`page-db__tl-bar${isSingle ? ' is-point' : ''}${isDragging ? ' is-dragging' : ''}${
                        item.colorName ? ` page-db__chip--${item.colorName}` : ''
                      }${condColors.row && !item.colorName ? ` page-db__tint--${condColors.row}` : ''}${
                        condColors.rowText ? ` page-db__text--${condColors.rowText}` : ''
                      }`}
                      role="button"
                      tabIndex={0}
                      style={barStyle}
                      title={`${isoOfDay(liveStartDay)}${liveEndDay > liveStartDay ? ` to ${isoOfDay(liveEndDay)}` : ''}`}
                      onPointerDown={(e) => beginDrag(e, item, 'move')}
                      onPointerMove={moveDrag}
                      onPointerUp={finishDrag}
                      onPointerCancel={() => setDrag(null)}
                      onDoubleClick={() => props.onOpen(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          props.onOpen(item.id)
                          return
                        }
                        nudgeBar(e, item, 'move')
                      }}
                    >
                      {(isHovered || isDragging) && (
                        <span className="page-db__tl-readout" aria-hidden="true">
                          {formatGanttDateTime(layout.startMs, zoom)}
                          {!isSingle ? ` – ${formatGanttDateTime(toMs(isoOfDay(liveEndDay)), zoom)}` : ''}
                        </span>
                      )}

                      <span
                        className="page-db__tl-handle page-db__tl-handle--start"
                        role="separator"
                        aria-orientation="horizontal"
                        aria-label={`${titleText} start`}
                        aria-valuenow={liveStartDay}
                        aria-valuetext={isoOfDay(liveStartDay)}
                        aria-valuemin={liveStartDay}
                        aria-valuemax={liveEndDay}
                        tabIndex={locked ? -1 : 0}
                        data-narrow={layout.width < 40 || undefined}
                        onPointerDown={(e) => beginDrag(e, item, 'resize-start')}
                        onPointerMove={moveDrag}
                        onPointerUp={finishDrag}
                        onPointerCancel={() => setDrag(null)}
                        onKeyDown={(e) => nudgeBar(e, item, 'start')}
                      />

                      {isSingle ? (
                        <span
                          className="page-db__tl-dot page-db__tl-milestone"
                          style={{ background: item.accentHex }}
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="page-db__tl-bar-content">
                          {item.row.icon && layout.width >= 26 ? (
                            <span className="page-db__tl-bar-icon" aria-hidden="true">
                              {rowIconNode(item.row.icon)}
                            </span>
                          ) : null}
                          {layout.width >= 96 ? <span className="page-db__tl-label">{titleText}</span> : null}
                        </span>
                      )}

                      <span
                        className="page-db__tl-handle page-db__tl-handle--end"
                        role="separator"
                        aria-orientation="horizontal"
                        aria-label={`${titleText} end`}
                        aria-valuenow={liveEndDay}
                        aria-valuetext={isoOfDay(liveEndDay)}
                        aria-valuemin={liveStartDay}
                        aria-valuemax={liveEndDay}
                        tabIndex={locked ? -1 : 0}
                        data-narrow={layout.width < 40 || undefined}
                        onPointerDown={(e) => beginDrag(e, item, 'resize-end')}
                        onPointerMove={moveDrag}
                        onPointerUp={finishDrag}
                        onPointerCancel={() => setDrag(null)}
                        onKeyDown={(e) => nudgeBar(e, item, 'end')}
                      />

                      {depProp && !locked ? (
                        <>
                          <button
                            type="button"
                            className="page-db__tl-conn-dot page-db__tl-conn-dot--start"
                            aria-label={`Connect dependency to start of ${titleText}`}
                            title="Drag to connect dependency"
                            onPointerDown={(e) => beginDepLink(e, item.id, 'start')}
                            onPointerMove={moveDepLink}
                            onPointerUp={finishDepLink}
                            onPointerCancel={() => setDepLink(null)}
                          >
                            <Link2 size={10} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="page-db__tl-conn-dot page-db__tl-conn-dot--end"
                            aria-label={`Connect dependency from end of ${titleText}`}
                            title="Drag to connect dependency"
                            onPointerDown={(e) => beginDepLink(e, item.id, 'end')}
                            onPointerMove={moveDepLink}
                            onPointerUp={finishDepLink}
                            onPointerCancel={() => setDepLink(null)}
                          >
                            <Link2 size={10} aria-hidden="true" />
                          </button>
                        </>
                      ) : null}
                    </div>

                    {isSingle || layout.width < 96 ? (
                      <span
                        className="page-db__tl-label page-db__tl-label--out"
                        style={{ left: layout.left + Math.max(layout.width, 20) + 8 }}
                        title={titleText}
                      >
                        {titleText}
                      </span>
                    ) : null}
                  </div>
                )
              })}
              {trailingHeight > 0 ? <div aria-hidden="true" style={{ height: trailingHeight }} /> : null}
            </div>

            {/* Sticky bottom range-drag Create Strip */}
            {locked || !props.onAddRowValues ? null : (
              <div
                className="page-db__tl-row page-db__tl-row--new page-db__tl-create-strip"
                style={{ height: CREATE_STRIP_H }}
                role="button"
                tabIndex={0}
                aria-label="Add an item on a day"
                title="Click or drag across days to create an item"
                onMouseMove={(e) => {
                  if (createDrag) return
                  setCreateHoverDay(dayFromClientX(e.clientX, e.currentTarget))
                }}
                onMouseLeave={() => {
                  if (!createDrag) setCreateHoverDay(null)
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  const day = dayFromClientX(e.clientX, e.currentTarget)
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setCreateDrag({ anchorDay: day, currentDay: day })
                }}
                onPointerMove={(e) => {
                  if (!createDrag) return
                  const day = dayFromClientX(e.clientX, e.currentTarget)
                  setCreateDrag((prev) => (prev ? { ...prev, currentDay: day } : null))
                }}
                onPointerUp={(e) => {
                  if (!createDrag) return
                  const endDay = dayFromClientX(e.clientX, e.currentTarget)
                  const anchor = createDrag.anchorDay
                  setCreateDrag(null)
                  createRangeFromDays(anchor, endDay)
                }}
                onPointerCancel={() => setCreateDrag(null)}
                onClick={(e) => {
                  // Supports programmatic .click() in tests and keyboard/accessibility click without pointerDown.
                  if (e.detail !== 0) return
                  const day = createHoverDay ?? dayOf(new Date(now).toISOString())
                  createRangeFromDays(day, day)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    const todayDay = dayOf(new Date(now).toISOString())
                    createRangeFromDays(todayDay, todayDay)
                  }
                }}
              >
                {createDrag ? (
                  (() => {
                    const lo = Math.min(createDrag.anchorDay, createDrag.currentDay)
                    const hi = Math.max(createDrag.anchorDay, createDrag.currentDay)
                    const preview = layoutBar(
                      toMs(isoOfDay(lo)),
                      addDays(new Date(toMs(isoOfDay(hi))), 1).getTime(),
                      rangeStartMs,
                      cellWidth,
                      zoom,
                    )
                    return (
                      <span className="page-db__tl-ghost is-range" style={{ left: preview.left, width: preview.width }}>
                        <span className="page-db__tl-ghost-plus">
                          + {isoOfDay(lo)}
                          {hi > lo ? ` → ${isoOfDay(hi)}` : ''}
                        </span>
                      </span>
                    )
                  })()
                ) : createHoverDay !== null ? (
                  (() => {
                    const preview = layoutBar(
                      toMs(isoOfDay(createHoverDay)),
                      addDays(new Date(toMs(isoOfDay(createHoverDay))), 1).getTime(),
                      rangeStartMs,
                      cellWidth,
                      zoom,
                    )
                    return (
                      <span
                        className="page-db__tl-ghost"
                        style={{ left: preview.left, width: Math.max(preview.width, 84) }}
                      >
                        <span className="page-db__tl-ghost-plus">+ {isoOfDay(createHoverDay)}</span>
                      </span>
                    )
                  })()
                ) : (
                  <span className="page-db__tl-newhint" style={{ left: effectiveScrollLeft + 10 }}>
                    + Click or drag to schedule an item
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {undatedRows.length > 0 ? (
        <details className="page-db__cal-undated">
          <summary>No date ({undatedRows.length})</summary>
          {undatedRows.map((r) => (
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
