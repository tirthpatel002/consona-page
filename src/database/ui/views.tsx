import { MoreHorizontal, Plus } from 'lucide-react'
import { Popover } from '../../editor/core'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { ComputedResult } from '../computed'
import { calculate, calculationsFor, type CalcResult } from '../query'
import type { Calculation, DatabaseSchema, PersonValue, Property, SelectOption, StoredRow, View } from '../types'
import { CellDisplay, CellEditor, OneLineChips, RelationCell, type RelationOption } from './cells'
import { formatDateText } from './dateFormat'
import { rowIconNode, RowIconMenuItem } from './rowIcon'
import { ROW_HEIGHT, WINDOW_FROM, windowRows } from './windowing'
import { AddPropertyMenu, PROPERTY_ICON, PropertyHeaderMenu } from './propertyUi'
import type { DatabaseStep } from '../engine'
import {
  clampWidth,
  colorsFor,
  formatNumber,
  minColumnWidth,
  moveColumn,
  moveTarget,
  setColumnWidth,
  type ColumnState,
} from './model'
import { Select } from './select'

export interface ViewBodyProps {
  readonly schema: DatabaseSchema
  readonly view: View
  readonly rows: readonly StoredRow[]
  readonly groups:
    | readonly {
        readonly key: string
        readonly label: string
        readonly rows: readonly StoredRow[]
        readonly sub?: readonly { readonly key: string; readonly label: string; readonly rows: readonly StoredRow[] }[]
      }[]
    | null
  readonly columns: readonly ColumnState[]
  readonly calculations: Readonly<Record<string, CalcResult>>
  readonly locked: boolean
  readonly readOnly?: boolean
  readonly now: number
  /** What a table says in place of its rows: rendered where the first row would be, above the New page row. */
  readonly empty?: ReactNode
  /** IANA zone the reader is in; relative dates and calendar days follow it. */
  readonly timeZone?: string
  readonly selected: ReadonlySet<string>
  readonly onSelect: (id: string, on: boolean) => void
  /** Select or clear many rows at once, so a header select-all is one change rather than a race of clicks. */
  readonly onSelectMany?: (ids: readonly string[], on: boolean) => void
  readonly onOpen: (id: string) => void
  readonly onDelete: (id: string) => void
  readonly onCell: (rowId: string, property: Property, value: unknown) => void
  readonly onColumns: (columns: ReturnType<typeof moveColumn>) => void
  readonly onCalc: (propertyId: string, fn: Calculation) => void
  readonly onAddRow: (group?: string) => void
  /** Schema edits from header menus (rename, sort, insert, hide, delete, add property). */
  readonly onEdit?: (steps: readonly DatabaseStep[]) => void
  readonly onMoreProperties?: () => void
  /** Sub-items: depth per row, which rows have children, which are open, progress, and actions. */
  readonly nest?: {
    readonly depth: ReadonlyMap<string, number>
    readonly parents: ReadonlySet<string>
    readonly expanded: ReadonlySet<string>
    readonly childCounts?: ReadonlyMap<string, number>
    readonly progress?: ReadonlyMap<string, number>
    readonly toggle: (id: string) => void
    readonly addChild: (id: string) => void
    readonly reparent?: (childId: string, parentId: string | null) => void
  }
  readonly onAddRowValues?: (values: Record<string, unknown>) => unknown
  /** Manual order: put a row before another, or last when `before` is null. */
  readonly onMoveRow?: (id: string, before: string | null) => void
  readonly onViewOptions?: (options: Record<string, View['options'][string]>) => void
  /** Runs a button property's action for a row. */
  readonly onRunButton?: (rowId: string, property: Property) => void
  /** Opens PropertiesPanel focused on one property from column header menu. */
  readonly onEditProperty?: (propertyId: string) => void
  /** Opens Filter panel with a condition for one column from header menu. */
  readonly onFilterBy?: (property: Property) => void
  /** Applies a quick drill-down filter (e.g. clicking a chart bar/slice). */
  readonly onQuickFilter?: (propertyId: string, value: string) => void
  /** Creates a new row in the target database of a relation property and returns its id. */
  readonly onCreateRelated?: (relationProperty: Property, title: string) => Promise<string | null>
  /** Stored rows (relation ids), worked-out titles, candidates per relation, formula errors, rich spans & rollups. */
  readonly stored?: ReadonlyMap<string, StoredRow>
  readonly titles?: ReadonlyMap<string, string>
  readonly candidates?: Readonly<Record<string, readonly RelationOption[]>>
  readonly errors?: Readonly<Record<string, Readonly<Record<string, string>>>>
  readonly rich?: ComputedResult['rich']
  readonly rollupOriginals?: ComputedResult['rollupOriginals']
}

/** One non-title cell: relation picker, read-only worked-out value, or the normal editor. */
function BodyCell({
  props,
  column,
  row,
  wrap,
}: {
  readonly props: ViewBodyProps
  readonly column: ColumnState
  readonly row: StoredRow
  readonly wrap: boolean
}) {
  const source = column.source
  if (source?.type === 'relation') {
    const ids = (props.stored?.get(row.id)?.values[source.id] as readonly string[] | undefined) ?? []
    return (
      <RelationCell
        property={source}
        ids={ids}
        titles={props.titles ?? new Map()}
        options={props.candidates?.[source.id] ?? []}
        disabled={props.locked}
        onOpenRelated={props.onOpen}
        {...(props.onCreateRelated && !props.locked
          ? { onCreateRelated: (title: string) => props.onCreateRelated?.(source, title) }
          : {})}
        onCommit={(next) => {
          props.onCell(row.id, source, next)
        }}
      />
    )
  }
  if (source) {
    const error = props.errors?.[source.id]?.[row.id]
    if (error)
      return (
        <span className="page-db__error" title={error}>
          Error
        </span>
      )
    return (
      <CellDisplay
        property={column.property}
        row={row}
        richSpans={props.rich?.[source.id]?.[row.id]}
        rollupOriginal={props.rollupOriginals?.[source.id]?.[row.id]}
      />
    )
  }
  if (column.property.type === 'button') {
    const config = column.property.config
    return (
      <button
        type="button"
        className="page-db__btn page-db__btn-cell"
        disabled={props.locked || config.action.length === 0}
        onClick={() => props.onRunButton?.(row.id, column.property)}
      >
        {config.label ?? column.property.name}
      </button>
    )
  }
  return (
    <CellEditor
      property={column.property}
      row={row}
      disabled={props.readOnly}
      wrap={wrap}
      onCommit={(v) => {
        props.onCell(row.id, column.property, v)
      }}
      {...(props.onEdit && !props.locked && column.property.type === 'person'
        ? {
            onCreatePerson: (people: readonly PersonValue[], next: readonly PersonValue[]) => {
              const p = column.property
              if (p.type !== 'person') return
              props.onEdit?.([
                { op: 'setPropertyConfig', id: p.id, config: { ...p.config, people } },
                { op: 'updateRow', id: row.id, values: { [p.id]: next } },
              ])
            },
          }
        : {})}
      {...(props.onEdit && !props.locked && ['select', 'multi_select', 'status'].includes(column.property.type)
        ? {
            onCreateOption: (options: readonly SelectOption[], next: unknown) => {
              const p = column.property
              if (p.type !== 'select' && p.type !== 'multi_select' && p.type !== 'status') return
              const added = options[options.length - 1]
              // A new status joins the first ("To-do") group.
              const config =
                p.type === 'status' && added
                  ? {
                      options,
                      groups: p.config.groups.map((g, i) =>
                        i === 0 ? { ...g, optionIds: [...g.optionIds, added.id] } : g,
                      ),
                    }
                  : { ...p.config, options }
              props.onEdit?.([
                { op: 'setPropertyConfig', id: p.id, config },
                { op: 'updateRow', id: row.id, values: { [p.id]: next } },
              ])
            },
          }
        : {})}
    />
  )
}

const CALC_LABEL: Record<string, string> = {
  none: 'Calculate',
  count: 'Count all',
  count_values: 'Count values',
  count_unique: 'Count unique',
  count_empty: 'Count empty',
  count_not_empty: 'Count not empty',
  percent_empty: 'Percent empty',
  percent_not_empty: 'Percent not empty',
  sum: 'Sum',
  average: 'Average',
  median: 'Median',
  min: 'Min',
  max: 'Max',
  range: 'Range',
  earliest: 'Earliest',
  latest: 'Latest',
  date_range: 'Date range',
  checked: 'Checked',
  unchecked: 'Unchecked',
  percent_checked: 'Percent checked',
  percent_unchecked: 'Percent unchecked',
}

const NUMERIC_VALUE_CALCS: ReadonlySet<Calculation> = new Set(['sum', 'average', 'median', 'min', 'max', 'range'])

export const calcText = (fn: Calculation, value: CalcResult | undefined, property?: Property): string => {
  if (value === undefined || value === null) return ''
  if (fn === 'date_range' && typeof value === 'number') {
    const n = Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100)
    return `${n} days`
  }
  if (typeof value === 'number') {
    const rounded = Number.isInteger(value) ? value : Math.round(value * 100) / 100
    if (fn.startsWith('percent')) return `${String(rounded)}%`
    if (property?.type === 'number' && NUMERIC_VALUE_CALCS.has(fn)) return formatNumber(rounded, property)
    return String(rounded)
  }
  if (fn === 'earliest' || fn === 'latest') {
    return formatDateText({ start: value }) || value
  }
  return value
}

/** Measures the ideal width of a column from its header and all rendered body cells in the table. */
function measureAutoFitWidth(table: HTMLTableElement | null, column: ColumnState): number {
  const minW = minColumnWidth(column.source ?? column.property)
  let best = minW
  if (!table) return clampWidth(best, minW)
  const th = [...table.querySelectorAll<HTMLElement>('thead th[data-col-id]')].find(
    (el) => el.dataset.colId === column.property.id,
  )
  const thName = th?.querySelector<HTMLElement>('.page-db__th-name')
  const headerMeasured = (thName?.scrollWidth ?? 0) + 42
  best = Math.max(best, headerMeasured, Math.ceil(column.property.name.length * 7.5 + 42))
  const cells = [...table.querySelectorAll<HTMLElement>('tbody td[data-col-id]')].filter(
    (el) => el.dataset.colId === column.property.id,
  )
  for (const td of cells) {
    const input = td.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'input.page-db__input, textarea.page-db__input',
    )
    if (input) {
      const text = input.value
      const longestLine = text.split('\n').reduce((m, line) => Math.max(m, line.length), 0)
      const extra = td.querySelector('.page-db__title-cell') ? 68 : 20
      const measured = Math.max(input.scrollWidth, Math.ceil(longestLine * 7.5 + 16)) + extra
      best = Math.max(best, measured)
      continue
    }
    const probe = td.querySelector<HTMLElement>('.page-db__chip-probe')
    if (probe && probe.children.length > 0) {
      let chipsWidth = 16
      for (const child of [...probe.children] as HTMLElement[]) {
        chipsWidth += Math.max(child.scrollWidth, Math.ceil((child.textContent?.length ?? 0) * 7.5 + 22)) + 6
      }
      best = Math.max(best, chipsWidth)
      continue
    }
    const textLen = (td.textContent ?? '').trim().length
    best = Math.max(best, td.scrollWidth + 8, Math.ceil(textLen * 7.5 + 28))
  }
  return clampWidth(best, minW)
}

function Header({
  column,
  index,
  columns,
  allColumns,
  view,
  locked,
  onColumns,
  props,
}: {
  readonly props: ViewBodyProps
  readonly column: ColumnState
  readonly index: number
  readonly columns: readonly ColumnState[]
  readonly allColumns: readonly ColumnState[]
  readonly view: View
  readonly locked: boolean
  readonly onColumns: ViewBodyProps['onColumns']
}) {
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; w: number; tableW: number } | null>(null)
  const sticky = stickyLeft(columns, view, index)
  const originalProp = column.source ?? props.schema.properties.find((p) => p.id === column.property.id)
  const iconType = originalProp?.type ?? column.property.type
  const minW = minColumnWidth(originalProp ?? column.property)

  const applyLiveWidth = (th: HTMLTableCellElement | null, width: number, baseW: number, baseTableW: number) => {
    if (!th) return
    const px = `${String(width)}px`
    th.style.width = px
    th.style.minWidth = px
    const table = th.closest('table')
    if (!table) return
    if (baseTableW > 0) {
      table.style.setProperty('--db-table-w', `${String(baseTableW + (width - baseW))}px`)
    }
    for (const td of table.querySelectorAll<HTMLElement>('tbody td[data-col-id]')) {
      if (td.dataset.colId !== column.property.id) continue
      td.style.width = px
      td.style.minWidth = px
    }
  }

  return (
    <th
      scope="col"
      className={`page-db__th${dragging ? ' is-dragging' : ''}${sticky === undefined ? '' : ' is-frozen'}`}
      style={{ width: column.width, minWidth: column.width, ...(sticky === undefined ? {} : { left: sticky }) }}
      draggable={!locked}
      data-col-id={column.property.id}
      data-prop={column.property.name}
      onDragStart={(e) => {
        setDragging(true)
        e.dataTransfer.setData('text/plain', column.property.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragEnd={() => {
        setDragging(false)
      }}
      onDragOver={(e) => {
        if (!locked) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        const id = e.dataTransfer.getData('text/plain')
        if (id && id !== column.property.id && !locked) onColumns(moveColumn(columns, id, index))
      }}
    >
      {props.onEdit ? (
        <PropertyHeaderMenu
          column={column}
          columnIndex={index}
          columns={columns}
          allColumns={allColumns}
          properties={props.schema.properties}
          view={view}
          locked={locked}
          onEdit={props.onEdit}
          onEditProperty={props.onEditProperty}
          onFilterBy={props.onFilterBy}
          onCalculate={props.onCalc}
        >
          <span className="page-db__th-icon" data-type={iconType} aria-hidden="true">
            {PROPERTY_ICON[iconType]}
          </span>
          <span className="page-db__th-name" title={column.property.name}>
            {column.property.name}
          </span>
        </PropertyHeaderMenu>
      ) : (
        <span className="page-db__th-static">
          <span className="page-db__th-icon" data-type={iconType} aria-hidden="true">
            {PROPERTY_ICON[iconType]}
          </span>
          <span className="page-db__th-name" title={column.property.name}>
            {column.property.name}
          </span>
        </span>
      )}
      {locked ? null : (
        <span
          className="page-db__resize"
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${column.property.name}`}
          tabIndex={0}
          onPointerDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
            const table = e.currentTarget.closest('table')
            const tableW = table ? Number.parseFloat(table.style.getPropertyValue('--db-table-w')) || 0 : 0
            start.current = { x: e.clientX, w: column.width, tableW }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (!start.current) return
            const next = clampWidth(start.current.w + e.clientX - start.current.x, minW)
            applyLiveWidth(e.currentTarget.closest('th'), next, start.current.w, start.current.tableW)
          }}
          onPointerUp={(e) => {
            if (!start.current) return
            const next = clampWidth(start.current.w + e.clientX - start.current.x, minW)
            start.current = null
            onColumns(setColumnWidth(columns, column.property.id, next))
          }}
          onDoubleClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            start.current = null
            const fit = measureAutoFitWidth(e.currentTarget.closest('table'), column)
            onColumns(setColumnWidth(columns, column.property.id, fit))
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') onColumns(setColumnWidth(columns, column.property.id, column.width + 20))
            if (e.key === 'ArrowLeft') onColumns(setColumnWidth(columns, column.property.id, column.width - 20))
          }}
        />
      )}
    </th>
  )
}

/** The row's own actions, at the end of the title cell: icon, open, duplicate, delete. */
function RowActions({
  label,
  icon,
  locked,
  onOpen,
  onIcon,
  onDuplicate,
  onDelete,
}: {
  readonly label: string
  readonly icon?: string | null
  readonly locked: boolean
  readonly onOpen: () => void
  readonly onIcon?: (icon: string | null) => void
  readonly onDuplicate?: () => void
  readonly onDelete: () => void
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement | null>(null)
  return (
    <span className="page-db__row-actions">
      <button
        ref={button}
        type="button"
        className="page-db__row-menu-btn"
        aria-label={`Actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((was) => !was)
        }}
      >
        <MoreHorizontal size={14} aria-hidden="true" />
      </button>
      {open ? (
        <Popover
          anchor={() => button.current?.getBoundingClientRect() ?? null}
          onClose={() => {
            setOpen(false)
          }}
          label={`Actions for ${label}`}
          className="page-db__card-menu page-db__row-menu"
          role="menu"
        >
          {locked || !onIcon ? null : (
            <RowIconMenuItem
              icon={icon}
              onPick={(next) => {
                setOpen(false)
                onIcon?.(next)
              }}
            />
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onOpen()
            }}
          >
            Open
          </button>
          {locked || !onDuplicate ? null : (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onDuplicate?.()
              }}
            >
              Duplicate
            </button>
          )}
          {locked ? null : (
            <button
              type="button"
              role="menuitem"
              className="page-db__card-menu-danger"
              onClick={() => {
                setOpen(false)
                onDelete()
              }}
            >
              Move to trash
            </button>
          )}
        </Popover>
      ) : null}
    </span>
  )
}

/** True while the database frame is phone-narrow, the width at which a reserved menu cell is too expensive. */
function useNarrowFrame(): boolean {
  // A test runner without matchMedia is a wide frame: the narrow layout is a width the browser reports.
  const query = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 600px)')
      : null
  const [narrow, setNarrow] = useState(() => query()?.matches ?? false)
  useEffect(() => {
    const media = query()
    if (!media) return
    const update = () => setNarrow(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return narrow
}

/** The checkbox gutter's width, kept in step with --db-gutter in database.css. */
const GUTTER_WIDTH = 32

/** Left offset of a frozen column, or undefined when the column scrolls. */
function stickyLeft(columns: readonly ColumnState[], view: View, index: number): number | undefined {
  if (index >= view.frozenColumns) return undefined
  // The gutter's own width, not a remembered number: a 4px shortfall leaves a slot where the columns
  // scrolling underneath show through beside the frozen title.
  let left = GUTTER_WIDTH
  for (let i = 0; i < index; i++) left += columns[i]?.width ?? 0
  return left
}

export function TableView(props: ViewBodyProps) {
  const { view, columns, groups, rows, locked, schema, now } = props
  // At phone width a reserved cell for the row menu costs a data column its whole width, so the menu
  // floats over the row the pointer is on instead. Wide frames keep the cell, where there is room.
  const narrow = useNarrowFrame()
  const [hovered, setHovered] = useState<{ id: string; top: number; right: number } | null>(null)
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set())
  const toggleGroupCollapsed = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  const hoveredRow = hovered ? (rows.find((r) => r.id === hovered.id) ?? null) : null
  const shown = columns.filter((c) => c.visible)
  const groupsOrAll = groups ?? [{ key: '', label: '', rows }]
  const calcProps = shown.filter((c) => calculationsFor(c.property.type).length > 1)
  // The footer is off until the reader opens it, and it opens itself once a column carries a calculation:
  // an unconfigured Calculate control under every column of every table is noise the reference does not draw.
  const [calcOpen, setCalcOpen] = useState(false)
  const hasCalc = calcProps.some((c) => {
    const fn = view.calculations[c.property.id]
    return fn !== undefined && fn !== 'none'
  })
  const showCalc = calcOpen || hasCalc
  const anyWrapped = view.wrapCells || shown.some((c) => c.wrap === true)
  const windowed = !groups && !anyWrapped && rows.length >= WINDOW_FROM
  const activeCalcs = shown
    .map((c) => ({ column: c, fn: view.calculations[c.property.id] ?? ('none' as Calculation) }))
    .filter((entry) => entry.fn !== 'none')
  // Dragging rows sets the manual order, which only means something while the view is not sorted or grouped.
  const manualOrder = !groups && view.sorts.length === 0 && !locked && !!props.onMoveRow
  const allSelected = rows.length > 0 && rows.every((r) => props.selected.has(r.id))
  const someSelected = rows.some((r) => props.selected.has(r.id))
  const order = rows.map((r) => r.id)
  const tableRef = useRef<HTMLTableElement>(null)
  const [frame, setFrame] = useState({ offset: 0, viewport: 900 })
  useEffect(() => {
    if (!windowed) return
    const update = () => {
      const table = tableRef.current
      if (!table) return
      const top = table.getBoundingClientRect().top
      const headHeight = table.tHead?.offsetHeight ?? 0
      const next = { offset: Math.round(-(top + headHeight)), viewport: window.innerHeight }
      setFrame((prev) =>
        Math.abs(prev.offset - next.offset) < ROW_HEIGHT * 4 && prev.viewport === next.viewport ? prev : next,
      )
    }
    update()
    window.addEventListener('scroll', update, { passive: true, capture: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, { capture: true })
      window.removeEventListener('resize', update)
    }
  }, [windowed])
  const titleColumn = shown.find((col) => col.property.type === 'title') ?? shown[0]
  /** The row's menu in one place: the trailing cell on a wide frame, floating over the row on a phone. */
  const rowMenu = (row: StoredRow) => (
    <RowActions
      label={String(row.values[titleColumn?.property.id ?? ''] ?? '') || 'Untitled'}
      icon={row.icon}
      locked={locked}
      onOpen={() => {
        props.onOpen(row.id)
      }}
      onIcon={
        props.onEdit
          ? (icon) => {
              props.onEdit?.([{ op: 'setRowIcon', id: row.id, icon }])
            }
          : undefined
      }
      onDuplicate={
        props.onEdit
          ? () => {
              props.onEdit?.([
                {
                  op: 'addRow',
                  values: {
                    ...row.values,
                    ...(titleColumn?.property.type === 'title'
                      ? {
                          [titleColumn.property.id]:
                            `${String(row.values[titleColumn.property.id] ?? 'Untitled')} copy`,
                        }
                      : {}),
                  },
                },
              ])
            }
          : undefined
      }
      onDelete={() => {
        props.onDelete(row.id)
      }}
    />
  )

  const row = (r: StoredRow) => {
    const colors = colorsFor(schema, view, r, now)
    const childCount = props.nest?.childCounts?.get(r.id) ?? 0
    const childProgress = props.nest?.progress?.get(r.id)
    return (
      <tr
        key={r.id}
        className={`page-db__row${colors.row ? ` page-db__tint--${colors.row}` : ''}${colors.rowText ? ` page-db__text--${colors.rowText}` : ''}`}
        data-row={r.id}
        onPointerEnter={(event) => {
          if (!narrow) return
          const box = event.currentTarget.getBoundingClientRect()
          const frame = event.currentTarget.closest('.page-db__scroll')?.getBoundingClientRect()
          // Fixed positioning measures from the window's right edge, not the frame's.
          setHovered({
            id: r.id,
            top: box.top + box.height / 2,
            right: window.innerWidth - (frame?.right ?? box.right) + 8,
          })
        }}
        onPointerLeave={() => {
          if (narrow) setHovered(null)
        }}
        onDragOver={(event) => {
          if (!manualOrder && !props.nest?.reparent) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
        }}
        onDrop={(event) => {
          const dragged = event.dataTransfer.getData('text/plain')
          if (!dragged || dragged === r.id) return
          event.preventDefault()
          const box = event.currentTarget.getBoundingClientRect()
          const relY = box.height > 0 ? (event.clientY - box.top) / box.height : 0.5
          // When sub-items are active, dropping onto the middle band (or with Shift held) reparents under this row.
          if (props.nest?.reparent && !locked && (event.shiftKey || (relY > 0.25 && relY < 0.75))) {
            props.nest.reparent(dragged, r.id)
            return
          }
          if (!manualOrder) return
          const target = moveTarget(order, dragged, r.id, event.clientY > box.top + box.height / 2)
          if (target) props.onMoveRow?.(target.id, target.before)
        }}
      >
        <td className="page-db__gutter">
          {manualOrder || (props.nest?.reparent && !locked) ? (
            <button
              type="button"
              className="page-db__grip"
              aria-label="Drag to reorder row"
              title={props.nest?.reparent ? 'Drag to reorder or drop onto row to nest' : 'Drag to reorder'}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', r.id)
                event.dataTransfer.effectAllowed = 'move'
              }}
            >
              ⠿
            </button>
          ) : null}
          <input
            type="checkbox"
            aria-label="Select row"
            checked={props.selected.has(r.id)}
            onChange={(e) => {
              props.onSelect(r.id, e.currentTarget.checked)
            }}
          />
        </td>
        {shown.map((c, i) => {
          const sticky = stickyLeft(shown, view, i)
          const cellColor = colors.cells[c.property.id]
          const cellText = colors.cellTexts?.[c.property.id]
          const cellWrap = c.wrap ?? view.wrapCells
          const rowTitle = String(r.values[c.property.id] ?? '') || 'Untitled'
          return (
            <td
              key={c.property.id}
              data-col-id={c.property.id}
              data-prop={c.property.name}
              className={`page-db__td${cellWrap ? ' is-wrap' : ''}${sticky === undefined ? '' : ' is-frozen'}${cellColor ? ` page-db__tint--${cellColor}` : ''}${cellText ? ` page-db__text--${cellText}` : ''}`}
              style={{ width: c.width, minWidth: c.width, ...(sticky === undefined ? {} : { left: sticky }) }}
            >
              {c.property.type === 'title' ? (
                <span
                  className="page-db__title-cell"
                  style={
                    props.nest ? { paddingLeft: `${String((props.nest.depth.get(r.id) ?? 0) * 1.25)}rem` } : undefined
                  }
                >
                  {props.nest ? (
                    props.nest.parents.has(r.id) ? (
                      <button
                        type="button"
                        className="page-db__icon-btn page-db__expand"
                        aria-expanded={props.nest.expanded.has(r.id)}
                        aria-label={`${props.nest.expanded.has(r.id) ? 'Collapse' : 'Expand'} sub-items`}
                        onClick={() => {
                          props.nest?.toggle(r.id)
                        }}
                      >
                        {props.nest.expanded.has(r.id) ? '▾' : '▸'}
                      </button>
                    ) : (
                      <span className="page-db__expand-gap" />
                    )
                  ) : null}
                  {r.icon ? (
                    <span className="page-db__row-icon" aria-hidden="true">
                      {rowIconNode(r.icon)}
                    </span>
                  ) : null}
                  <OneLineChips.Provider value={!cellWrap}>
                    <CellEditor
                      property={c.property}
                      row={r}
                      disabled={props.readOnly}
                      wrap={cellWrap}
                      onCommit={(v) => {
                        props.onCell(r.id, c.property, v)
                      }}
                    />
                  </OneLineChips.Provider>
                  {childCount > 0 ? (
                    <span
                      className="page-db__sub-badge"
                      title={
                        childProgress !== undefined
                          ? `${String(childCount)} sub-items (${String(Math.round(childProgress * 100))}% done)`
                          : `${String(childCount)} sub-items`
                      }
                    >
                      {childCount}
                      {childProgress !== undefined ? ` · ${String(Math.round(childProgress * 100))}%` : ''}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className="page-db__open page-db__title-open"
                    aria-label={`Open ${rowTitle}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      props.onOpen(r.id)
                    }}
                  >
                    OPEN
                  </button>
                  {props.nest && !locked ? (
                    <button
                      type="button"
                      className="page-db__open"
                      aria-label="Add sub-item"
                      onClick={() => {
                        props.nest?.addChild(r.id)
                      }}
                    >
                      + Sub
                    </button>
                  ) : null}
                </span>
              ) : (
                <OneLineChips.Provider value={!cellWrap}>
                  <BodyCell props={props} column={c} row={r} wrap={cellWrap} />
                </OneLineChips.Provider>
              )}
            </td>
          )
        })}
        <td className={narrow ? 'page-db__end is-floating' : 'page-db__end'}>{narrow ? null : rowMenu(r)}</td>
        <td className="page-db__fill" aria-hidden="true" />
      </tr>
    )
  }
  const tableWidth = GUTTER_WIDTH + shown.reduce((sum, c) => sum + c.width, 0) + (narrow ? 0 : 28)
  return (
    <div className="page-db__scroll">
      <table
        ref={tableRef}
        className={`page-db__table${view.showVerticalLines ? ' has-lines' : ''}`}
        data-density={view.rowDensity ?? 'default'}
        style={{ '--db-table-w': `${String(tableWidth)}px` } as CSSProperties}
        aria-label="Database table"
        aria-rowcount={windowed ? rows.length + 1 : undefined}
      >
        <thead>
          <tr>
            <th className="page-db__gutter" aria-label="Select">
              {locked || rows.length === 0 ? null : (
                <input
                  type="checkbox"
                  className="page-db__select-all"
                  aria-label={allSelected ? 'Clear the row selection' : 'Select every row'}
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected && !allSelected
                  }}
                  onChange={(event) => {
                    const on = event.currentTarget.checked
                    const ids = rows.map((r) => r.id)
                    if (props.onSelectMany) props.onSelectMany(ids, on)
                    else for (const id of ids) props.onSelect(id, on)
                  }}
                />
              )}
            </th>
            {shown.map((c, i) => (
              <Header
                key={c.property.id}
                column={c}
                index={i}
                columns={shown}
                allColumns={columns}
                view={view}
                locked={locked}
                props={props}
                onColumns={(cols) => {
                  // Reordering inside the visible list must keep hidden ones; rebuild from all columns.
                  const hidden = columns.filter((x) => !x.visible)
                  const full = [
                    ...cols,
                    ...hidden.map((h) => ({
                      property: h.property.id,
                      visible: false,
                      width: h.width,
                      ...(h.wrap !== undefined ? { wrap: h.wrap } : {}),
                    })),
                  ]
                  props.onColumns(full)
                }}
              />
            ))}
            <th className="page-db__end">
              {props.onEdit && !locked ? (
                <AddPropertyMenu
                  properties={props.schema.properties}
                  onEdit={props.onEdit}
                  onMore={props.onMoreProperties}
                />
              ) : null}
            </th>
            <th className="page-db__fill" aria-hidden="true" />
          </tr>
        </thead>
        {groupsOrAll.map((g) => {
          const isCollapsed = Boolean(groups && collapsedGroups.has(g.key))
          return (
            <tbody key={g.key} className="page-db__group">
              {groups ? (
                <tr className="page-db__group-head">
                  <th colSpan={shown.length + 3} scope="colgroup">
                    {/* The label sticks inside the cell: the cell itself spans the whole table, so pinning
                        the cell does nothing once the columns scroll. */}
                    <span className="page-db__group-label">
                      <button
                        type="button"
                        className="page-db__icon-btn page-db__group-toggle"
                        aria-expanded={!isCollapsed}
                        aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} group ${g.label || 'No value'}`}
                        onClick={() => toggleGroupCollapsed(g.key)}
                      >
                        {isCollapsed ? '▸' : '▾'}
                      </button>
                      {g.label || 'No value'} <span className="page-db__muted">{g.rows.length}</span>
                      {activeCalcs.length > 0 ? (
                        <span className="page-db__group-calcs">
                          {activeCalcs.map(({ column: col, fn }) => {
                            const text = calcText(fn, calculate(col.property, g.rows, fn), col.property)
                            if (!text) return null
                            return (
                              <span key={col.property.id} className="page-db__group-calc">
                                <span className="page-db__group-calc-name">{CALC_LABEL[fn] ?? fn}</span>{' '}
                                <span className="page-db__group-calc-val">{text}</span>
                              </span>
                            )
                          })}
                        </span>
                      ) : null}
                    </span>
                  </th>
                </tr>
              ) : null}
              {isCollapsed ? null : windowed ? (
                <WindowedRows rows={g.rows} frame={frame} span={shown.length + 3} render={row} />
              ) : (
                g.rows.map(row)
              )}
            </tbody>
          )
        })}
        {rows.length === 0 && props.empty ? (
          <tbody className="page-db__emptyrow">
            <tr>
              <td className="page-db__td" colSpan={shown.length + 3}>
                {props.empty}
              </td>
            </tr>
          </tbody>
        ) : null}
        {locked ? null : (
          <tbody className="page-db__newrow">
            <tr>
              <td colSpan={shown.length + 3}>
                <button
                  type="button"
                  className="page-db__newrow-btn"
                  onClick={() => {
                    props.onAddRow()
                  }}
                >
                  <Plus size={15} /> New page
                </button>
              </td>
            </tr>
          </tbody>
        )}
        {showCalc ? (
          <tfoot>
            <tr className="page-db__calc">
              <td className="page-db__gutter" />
              {shown.map((c, i) => {
                const fn = view.calculations[c.property.id] ?? 'none'
                const offered = calcProps.some((p) => p.property.id === c.property.id)
                const sticky = stickyLeft(shown, view, i)
                return (
                  <td
                    key={c.property.id}
                    className={`page-db__td${sticky === undefined ? '' : ' is-frozen'}`}
                    style={sticky === undefined ? undefined : { left: sticky }}
                  >
                    {offered ? (
                      <label className="page-db__calc-cell">
                        <Select
                          aria-label={`Calculate ${c.property.name}`}
                          disabled={locked}
                          value={fn}
                          onChange={(e) => {
                            props.onCalc(c.property.id, e.currentTarget.value as Calculation)
                          }}
                        >
                          {calculationsFor(c.property.type).map((f) => (
                            <option key={f} value={f}>
                              {CALC_LABEL[f] ?? f}
                            </option>
                          ))}
                        </Select>
                        {fn === 'none' ? null : (
                          <span className="page-db__calc-value">
                            {calcText(fn, props.calculations[c.property.id], c.property)}
                          </span>
                        )}
                      </label>
                    ) : null}
                  </td>
                )
              })}
              <td className="page-db__end" />
              <td className="page-db__fill" aria-hidden="true" />
            </tr>
          </tfoot>
        ) : null}
      </table>
      {!showCalc && calcProps.length > 0 ? (
        <button type="button" className="page-db__calc-open" onClick={() => setCalcOpen(true)}>
          Calculate
        </button>
      ) : null}
      {/* The menu floats over the row instead of holding a cell: at phone width that cell was a data
          column's whole width. */}
      {narrow && hovered && hoveredRow ? (
        <div className="page-db__row-float" style={{ top: hovered.top, right: hovered.right }}>
          {rowMenu(hoveredRow)}
        </div>
      ) : null}
    </div>
  )
}

export function ListView(props: ViewBodyProps) {
  const { view, columns, groups, rows, schema, now, locked } = props
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set())
  const toggleGroupCollapsed = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  const title = columns.find((c) => c.property.type === 'title')
  const extras = columns.filter((c) => c.visible && c.property.type !== 'title')
  const groupsOrAll = groups ?? [{ key: '', label: '', rows }]
  const manualOrder = !groups && view.sorts.length === 0 && !locked && !!props.onMoveRow
  const order = rows.map((r) => r.id)

  return (
    <div className="page-db__list" role="list" aria-label="Database list">
      {groupsOrAll.map((g) => {
        const isCollapsed = Boolean(groups && collapsedGroups.has(g.key))
        return (
          <div key={g.key} className="page-db__group">
            {groups ? (
              <div className="page-db__group-head">
                <button
                  type="button"
                  className="page-db__icon-btn page-db__group-toggle"
                  aria-expanded={!isCollapsed}
                  aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} group ${g.label || 'No value'}`}
                  onClick={() => toggleGroupCollapsed(g.key)}
                >
                  {isCollapsed ? '▸' : '▾'}
                </button>
                {g.label || 'No value'} <span className="page-db__muted">{g.rows.length}</span>
              </div>
            ) : null}
            {isCollapsed
              ? null
              : g.rows.map((r) => {
                  const colors = colorsFor(schema, view, r, now)
                  const depth = props.nest?.depth.get(r.id) ?? 0
                  const childCount = props.nest?.childCounts?.get(r.id) ?? 0
                  const childProgress = props.nest?.progress?.get(r.id)
                  const style: CSSProperties = depth > 0 ? { paddingLeft: `${String(depth * 1.25 + 0.5)}rem` } : {}
                  return (
                    <div
                      key={r.id}
                      role="listitem"
                      className={`page-db__list-row${colors.row ? ` page-db__tint--${colors.row}` : ''}${colors.rowText ? ` page-db__text--${colors.rowText}` : ''}`}
                      data-row={r.id}
                      style={style}
                      onDragOver={(event) => {
                        if (!manualOrder) return
                        event.preventDefault()
                        event.dataTransfer.dropEffect = 'move'
                      }}
                      onDrop={(event) => {
                        if (!manualOrder) return
                        const dragged = event.dataTransfer.getData('text/plain')
                        if (!dragged) return
                        event.preventDefault()
                        const box = event.currentTarget.getBoundingClientRect()
                        const target = moveTarget(order, dragged, r.id, event.clientY > box.top + box.height / 2)
                        if (target) props.onMoveRow?.(target.id, target.before)
                      }}
                    >
                      {manualOrder ? (
                        <button
                          type="button"
                          className="page-db__grip"
                          aria-label="Drag to reorder row"
                          title="Drag to reorder"
                          draggable
                          onDragStart={(event) => {
                            event.dataTransfer.setData('text/plain', r.id)
                            event.dataTransfer.effectAllowed = 'move'
                          }}
                        >
                          ⠿
                        </button>
                      ) : null}
                      {props.nest ? (
                        props.nest.parents.has(r.id) ? (
                          <button
                            type="button"
                            className="page-db__icon-btn page-db__expand"
                            aria-expanded={props.nest.expanded.has(r.id)}
                            aria-label={`${props.nest.expanded.has(r.id) ? 'Collapse' : 'Expand'} sub-items`}
                            onClick={() => props.nest?.toggle(r.id)}
                          >
                            {props.nest.expanded.has(r.id) ? '▾' : '▸'}
                          </button>
                        ) : (
                          <span className="page-db__expand-gap" />
                        )
                      ) : null}
                      <input
                        type="checkbox"
                        aria-label="Select row"
                        checked={props.selected.has(r.id)}
                        onChange={(e) => {
                          props.onSelect(r.id, e.currentTarget.checked)
                        }}
                      />
                      {r.icon ? (
                        <span className="page-db__row-icon" aria-hidden="true">
                          {rowIconNode(r.icon)}
                        </span>
                      ) : null}
                      {title ? (
                        <span className="page-db__list-title">
                          <CellEditor
                            property={title.property}
                            row={r}
                            disabled={props.locked}
                            onCommit={(v) => {
                              props.onCell(r.id, title.property, v)
                            }}
                          />
                          {childCount > 0 ? (
                            <span className="page-db__sub-badge">
                              {childCount}
                              {childProgress !== undefined ? ` · ${String(Math.round(childProgress * 100))}%` : ''}
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                      <span className="page-db__list-props">
                        {extras.map((c) => {
                          const tint = colors.cells[c.property.id]
                          const cellText = colors.cellTexts?.[c.property.id]
                          return (
                            <span
                              key={c.property.id}
                              className={`page-db__list-prop${tint ? ` page-db__tint--${tint}` : ''}${cellText ? ` page-db__text--${cellText}` : ''}`}
                              title={c.property.name}
                            >
                              <CellDisplay
                                property={c.property}
                                row={r}
                                richSpans={props.rich?.[c.property.id]?.[r.id]}
                                rollupOriginal={props.rollupOriginals?.[c.property.id]?.[r.id]}
                              />
                            </span>
                          )
                        })}
                      </span>
                      <button
                        type="button"
                        className="page-db__open"
                        aria-label="Open row"
                        onClick={() => {
                          props.onOpen(r.id)
                        }}
                      >
                        Open
                      </button>
                      {props.locked ? null : (
                        <button
                          type="button"
                          className="page-db__icon-btn page-db__row-x"
                          aria-label="Delete row"
                          onClick={() => {
                            props.onDelete(r.id)
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )
                })}
          </div>
        )
      })}
      {locked ? null : (
        <button
          type="button"
          className="page-db__newrow-btn page-db__list-new"
          onClick={() => {
            props.onAddRow()
          }}
        >
          <Plus size={15} aria-hidden="true" /> New page
        </button>
      )}
    </div>
  )
}

function WindowedRows({
  rows,
  frame,
  span,
  render,
}: {
  readonly rows: readonly StoredRow[]
  readonly frame: { readonly offset: number; readonly viewport: number }
  readonly span: number
  readonly render: (row: StoredRow) => React.ReactNode
}) {
  const w = windowRows(rows.length, frame.offset, frame.viewport)
  return (
    <>
      {w.before > 0 ? (
        <tr aria-hidden="true" data-spacer="before">
          <td colSpan={span} style={{ height: w.before, padding: 0, border: 0 }} />
        </tr>
      ) : null}
      {rows.slice(w.start, w.end).map(render)}
      {w.after > 0 ? (
        <tr aria-hidden="true" data-spacer="after">
          <td colSpan={span} style={{ height: w.after, padding: 0, border: 0 }} />
        </tr>
      ) : null}
    </>
  )
}
