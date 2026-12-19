import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, EyeOff, MoreHorizontal, Plus } from 'lucide-react'
import { Popover } from '../../editor/core'
import { isIsoDate, isSafeImageUrl } from '../properties'
import { calculate } from '../query'
import { newId } from '../schema'
import type { Calculation, Color, Property, StoredRow } from '../types'
import { RowIconMenuItem, rowIconNode } from './rowIcon'
import { CellDisplay } from './cells'
import { useDatabaseHost } from './host'
import { colorsFor, moveTarget } from './model'
import { Select } from './select'
import { calcText, type ViewBodyProps } from './views'

/** The value a card takes when it moves into a group, or `null` when the property cannot be set by moving. */
export function valueForGroup(property: Property | undefined, key: string): { value: unknown } | null {
  if (!property) return null
  switch (property.type) {
    case 'select':
    case 'status':
      return { value: key === '' ? null : key }
    case 'multi_select':
      return { value: key === '' ? [] : [key] }
    case 'checkbox':
      return { value: key === 'checked' }
    case 'verification':
      return { value: key === 'verified' ? { state: 'verified' } : { state: 'unverified' } }
    case 'person': {
      if (key === '') return { value: [] }
      const match = property.config.people.find((p) => p.id === key)
      return match ? { value: [match] } : null
    }
    case 'date': {
      if (key === '') return { value: null }
      if (isIsoDate(key)) return { value: { start: key } }
      const todayMs = Date.now()
      const iso = (offsetDays: number) => new Date(todayMs + offsetDays * 86_400_000).toISOString().slice(0, 10)
      if (key === 'today') return { value: { start: iso(0) } }
      if (key === 'tomorrow') return { value: { start: iso(1) } }
      if (key === 'overdue') return { value: { start: iso(-1) } }
      if (key === 'next_7_days') return { value: { start: iso(3) } }
      if (key === 'later') return { value: { start: iso(14) } }
      return null
    }
    default:
      return null
  }
}

/** The first image-like file of a files property or page cover, as a cover URL or blobId. */
export function coverOf(row: StoredRow, propertyId: string | undefined): string | null {
  if (!propertyId) return null
  if (propertyId === '__page_cover__') {
    return row.cover && isSafeImageUrl(row.cover) ? row.cover : null
  }
  if (propertyId === '__page_content__') {
    return null
  }
  const files = row.values[propertyId]
  if (!Array.isArray(files)) return null
  for (const f of files as readonly { url?: string; blobId?: string; name: string }[]) {
    if (f.url && isSafeImageUrl(f.url)) return f.url
  }
  return null
}

function firstBlobIdOf(row: StoredRow, propertyId: string | undefined): string | null {
  if (!propertyId || propertyId.startsWith('__')) return null
  const files = row.values[propertyId]
  if (!Array.isArray(files)) return null
  for (const f of files as readonly { url?: string; blobId?: string }[]) {
    if (!f.url && f.blobId) return f.blobId
  }
  return null
}

function useResolvedCover(row: StoredRow, coverProperty: string | undefined): string | null {
  const host = useDatabaseHost()
  const direct = coverOf(row, coverProperty)
  const blobId = direct ? null : firstBlobIdOf(row, coverProperty)
  const [resolved, setResolved] = useState<{ id: string; url: string } | null>(null)
  useEffect(() => {
    if (!blobId || !host?.resolveBlobUrl) return
    let live = true
    void Promise.resolve(host.resolveBlobUrl(blobId)).then((url) => {
      if (live && url && isSafeImageUrl(url)) setResolved({ id: blobId, url })
    })
    return () => {
      live = false
    }
  }, [blobId, host])
  if (direct) return direct
  return blobId && resolved?.id === blobId ? resolved.url : null
}

function groupOptionColor(property: Property | undefined, key: string): Color | null {
  if (!property || !key) return null
  if (property.type === 'select' || property.type === 'multi_select' || property.type === 'status') {
    const opt = property.config.options.find((o) => o.id === key)
    if (opt) return opt.color
    if (property.type === 'status') {
      const grp = property.config.groups.find((g) => g.id === key)
      if (grp) return grp.color
    }
  }
  return null
}

/** How many property values a card shows before the rest are counted. A view can widen or narrow this. */
export const CARD_FIELDS = 4

/**
 * Field types that take the card's whole row: a date is not one more chip in the run, and a field whose value is
 * a run of chips wraps to a second line in a half-width cell, which pushed every field below it out of the card.
 */
const WHOLE_ROW_KINDS = new Set([
  'date',
  'created_time',
  'last_edited_time',
  'multi_select',
  'person',
  'files',
  'relation',
])

function cardProperties(props: ViewBodyProps): readonly ViewBodyProps['columns'][number][] {
  const chosen = props.view.options['cardProperties']
  if (Array.isArray(chosen)) {
    const ids = chosen.filter((id): id is string => typeof id === 'string')
    return ids.flatMap((id) => {
      const column = props.columns.find((c) => c.property.id === id)
      return column ? [column] : []
    })
  }
  return props.columns.filter((c) => c.visible)
}

function Card({
  props,
  row,
  cover,
  coverProperty,
  coverFit = 'cover',
  labels,
  countHidden = true,
  draggableCard,
  onDropOnCard,
}: {
  readonly props: ViewBodyProps
  readonly row: StoredRow
  readonly cover?: string | null
  /** The property drawn as the card's cover image; it is not repeated as a value. */
  readonly coverProperty?: string
  readonly coverFit?: 'cover' | 'contain'
  /** Overrides the view's own label setting for this card: a gallery card labels its fields unless told not to. */
  readonly labels?: boolean
  /** Whether fields past the card's budget are counted in a "+n more". A gallery card holds a fixed set instead. */
  readonly countHidden?: boolean
  readonly draggableCard?: boolean
  readonly onDropOnCard?: (draggedId: string, targetId: string, below: boolean) => void
}) {
  const storedRow = props.stored?.get(row.id) ?? row
  const resolvedCover = useResolvedCover(storedRow, coverProperty)
  const finalCover = cover !== undefined ? cover : resolvedCover
  const showPageSnippet = coverProperty === '__page_content__'
  const firstTextProp = showPageSnippet ? props.schema.properties.find((p) => p.type === 'text') : undefined
  const pageSnippet = firstTextProp ? String(row.values[firstTextProp.id] ?? '') : ''

  const title = props.columns.find((c) => c.property.type === 'title')
  const text = title ? String(row.values[title.property.id] ?? '') : ''
  const groupProp = props.view.group
    ? props.schema.properties.find((p) => p.id === props.view.group?.property)
    : undefined
  const movable =
    draggableCard ?? ((valueForGroup(groupProp, '') !== null || Boolean(props.onMoveRow)) && !props.locked)
  const fields = typeof props.view.options['cardRows'] === 'number' ? props.view.options['cardRows'] : CARD_FIELDS
  const colors = colorsFor(props.schema, props.view, row, props.now)

  // Every property the card holds, each drawn by its own type renderer. Which of them fit is a layout question,
  // answered after the card is measured, so a narrow card shows fewer chips and a wide one shows more.
  const previews: { id: string; name: string; kind: string; node: React.ReactNode }[] = []
  for (const c of cardProperties(props)) {
    if (c.property.type === 'title') continue
    if (coverProperty !== undefined && c.property.id === coverProperty) continue
    // The column already says what the group-by property holds, so the card does not repeat it.
    if (c.property.id === props.view.group?.property || c.property.id === props.view.subGroup?.property) continue
    if (c.property.type === 'button') {
      const cfg = c.property.config
      previews.push({
        id: c.property.id,
        name: c.property.name,
        kind: 'button',
        node: (
          <button
            type="button"
            className="page-db__btn page-db__btn-cell"
            disabled={props.locked || cfg.action.length === 0}
            onClick={(e) => {
              e.stopPropagation()
              props.onRunButton?.(row.id, c.property)
            }}
          >
            {cfg.label ?? c.property.name}
          </button>
        ),
      })
      continue
    }
    if (c.source?.type === 'relation') {
      const ids = (props.stored?.get(row.id)?.values[c.source.id] as readonly string[] | undefined) ?? []
      if (!ids.length) continue
      previews.push({
        id: c.property.id,
        name: c.property.name,
        kind: c.property.type,
        node: <span className="page-db__muted">{ids.map((id) => props.titles?.get(id) ?? '').join(', ')}</span>,
      })
      continue
    }
    const richSpans = props.rich?.[c.property.id]?.[row.id]
    const rollupOriginal = props.rollupOriginals?.[c.property.id]?.[row.id]
    const raw = row.values[c.property.id]
    if (!richSpans && !rollupOriginal && (raw === undefined || raw === '' || (Array.isArray(raw) && raw.length === 0)))
      continue
    previews.push({
      id: c.property.id,
      name: c.property.name,
      kind: c.property.type,
      node: <CellDisplay property={c.property} row={row} richSpans={richSpans} rollupOriginal={rollupOriginal} />,
    })
  }

  // A card with a fixed field set holds the same properties at every width: the set is the view's budget, and a
  // property past it stays out rather than turning into a count that differs by width.
  const shown = countHidden ? previews : previews.slice(0, fields)

  const checked = props.selected.has(row.id)
  const [menuOpen, setMenuOpen] = useState(false)
  const propsRef = useRef<HTMLDivElement | null>(null)
  const cardRef = useRef<HTMLElement | null>(null)
  const [fieldColumns, setFieldColumns] = useState(1)
  const wholeRow = shown.filter((p) => WHOLE_ROW_KINDS.has(p.kind)).length
  const budget = countHidden ? fields : Math.min(fields, shown.length)
  const rows = Math.max(1, Math.ceil((budget - wholeRow) / fieldColumns) + wholeRow)

  useEffect(() => {
    const el = cardRef.current
    if (!el) return
    const measure = () => {
      const width = el.getBoundingClientRect().width
      setFieldColumns(width >= 280 ? 2 : 1)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])

  const showLabels = labels ?? props.view.options['cardLabels'] === true
  const [clipped, setClipped] = useState<readonly string[]>([])

  useLayoutEffect(() => {
    const el = propsRef.current
    if (!el) return
    const measure = () => {
      const chips = [...el.querySelectorAll<HTMLElement>('[data-card-prop]')]
      if (!chips.length) return
      const firstTop = chips[0]?.getBoundingClientRect().top ?? 0
      const rowTop = chips.map((chip) => chip.getBoundingClientRect().top - firstTop)
      const step = rowTop.find((top) => top > 1) ?? 0
      const names = chips
        .filter((_, i) => (step > 0 ? Math.round((rowTop[i] ?? 0) / step) : 0) >= rows)
        .map((chip) => chip.dataset['cardProp'] ?? '')
        .filter(Boolean)
      setClipped((was) => (was.join('\u0000') === names.join('\u0000') ? was : names))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [row.id, rows, previews.length])

  return (
    <article
      ref={cardRef}
      className={`page-db__card${checked ? ' page-db__card--selected' : ''}${colors.row ? ` page-db__tint--${colors.row}` : ''}${colors.rowText ? ` page-db__text--${colors.rowText}` : ''}`}
      data-row={row.id}
      draggable={movable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', row.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => {
        if (!onDropOnCard || props.locked) return
        e.preventDefault()
      }}
      onDrop={(e) => {
        if (!onDropOnCard || props.locked) return
        const dragged = e.dataTransfer.getData('text/plain')
        if (!dragged || dragged === row.id) return
        const box = e.currentTarget.getBoundingClientRect()
        const below = e.clientY > box.top + box.height / 2
        onDropOnCard(dragged, row.id, below)
      }}
    >
      {finalCover ? (
        <img
          className={`page-db__card-cover${coverFit === 'contain' ? ' is-contain' : ''}`}
          src={finalCover}
          alt=""
          loading="lazy"
        />
      ) : showPageSnippet ? (
        <div className="page-db__card-preview-box">
          {pageSnippet ? (
            <p className="page-db__card-snippet">{pageSnippet}</p>
          ) : (
            <span className="page-db__muted">Empty page</span>
          )}
        </div>
      ) : null}
      <div className="page-db__card-head">
        {props.locked ? null : (
          <input
            type="checkbox"
            className="page-db__card-check"
            aria-label={`Select ${text || 'Untitled'}`}
            checked={checked}
            onChange={(e) => {
              props.onSelect(row.id, e.currentTarget.checked)
            }}
          />
        )}
        {row.icon ? (
          <span className="page-db__row-icon" aria-hidden="true">
            {rowIconNode(row.icon)}
          </span>
        ) : null}
        <button
          type="button"
          className="page-db__card-title"
          onClick={() => {
            props.onOpen(row.id)
          }}
        >
          {text || 'Untitled'}
        </button>
        <Popover
          open={menuOpen}
          onOpenChange={setMenuOpen}
          label={`Actions for ${text || 'Untitled'}`}
          className="page-db__card-menu"
          role="menu"
          trigger={({ toggle }) => (
            <button
              type="button"
              className="page-db__card-menu-btn"
              aria-label={`Actions for ${text || 'Untitled'}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={toggle}
            >
              <MoreHorizontal size={14} aria-hidden="true" />
            </button>
          )}
        >
          {props.locked ? null : (
            <RowIconMenuItem
              icon={row.icon}
              onPick={(icon) => {
                setMenuOpen(false)
                props.onEdit?.([{ op: 'setRowIcon', id: row.id, icon }])
              }}
            />
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false)
              props.onOpen(row.id)
            }}
          >
            Open
          </button>
          {props.locked ? null : (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false)
                props.onAddRowValues?.({
                  ...row.values,
                  ...(title ? { [title.property.id]: `${text || 'Untitled'} copy` } : {}),
                })
              }}
            >
              Duplicate
            </button>
          )}
          {props.locked ? null : (
            <button
              type="button"
              role="menuitem"
              className="page-db__card-menu-danger"
              onClick={() => {
                setMenuOpen(false)
                props.onDelete(row.id)
              }}
            >
              Move to trash
            </button>
          )}
        </Popover>
      </div>
      {previews.length ? (
        <div className="page-db__card-body">
          <div
            className="page-db__card-props"
            ref={propsRef}
            style={{ '--card-rows': rows, '--card-columns': fieldColumns } as React.CSSProperties}
          >
            {shown.map((p) => {
              const cellTint = colors.cells[p.id]
              return (
                <span
                  key={p.id}
                  className={`page-db__card-field${cellTint ? ` page-db__tint--${cellTint}` : ''}`}
                  data-card-prop={p.name}
                  data-kind={p.kind}
                  data-wide={WHOLE_ROW_KINDS.has(p.kind) ? '' : undefined}
                >
                  {showLabels ? <span className="page-db__card-label">{p.name}</span> : null}
                  <span className="page-db__card-value">{p.node}</span>
                </span>
              )
            })}
          </div>
          {countHidden && clipped.length ? (
            <span className="page-db__card-rest" title={clipped.join(', ')}>{`+${String(clipped.length)} more`}</span>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}

const BOARD_CALCS: readonly Calculation[] = ['count', 'sum', 'average', 'min', 'max']

export function BoardView(props: ViewBodyProps) {
  const { view, schema, groups, rows, locked } = props
  const [over, setOver] = useState<string | null>(null)
  const [collapsedCols, setCollapsedCols] = useState<ReadonlySet<string>>(new Set())
  const [collapsedLanes, setCollapsedLanes] = useState<ReadonlySet<string>>(new Set())
  const [addingGroup, setAddingGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const boardRef = useRef<HTMLDivElement | null>(null)
  const [more, setMore] = useState({ start: false, end: false })
  useEffect(() => {
    const el = boardRef.current
    if (!el) return
    const read = () => {
      const max = el.scrollWidth - el.clientWidth
      setMore({ start: el.scrollLeft > 4, end: max - el.scrollLeft > 4 })
    }
    read()
    el.addEventListener('scroll', read, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    observer?.observe(el)
    return () => {
      el.removeEventListener('scroll', read)
      observer?.disconnect()
    }
  }, [])
  const groupProp = view.group ? schema.properties.find((p) => p.id === view.group?.property) : undefined
  const subGroupProp = view.subGroup ? schema.properties.find((p) => p.id === view.subGroup?.property) : undefined
  if (!groups || !groupProp) {
    return <p className="page-db__muted">Choose a property to group the board by (Group tab).</p>
  }
  const coverProp =
    typeof view.options['cover'] === 'string' && view.options['cover'] ? view.options['cover'] : undefined
  const coverFit = view.options['coverFit'] === 'contain' ? 'contain' : 'cover'
  const colorColumns = view.options['colorColumns'] === true
  const settable = valueForGroup(groupProp, '') !== null
  const numProps = schema.properties.filter((p) => p.type === 'number')
  const boardCalc = (BOARD_CALCS as readonly unknown[]).includes(view.options['boardCalc'])
    ? (view.options['boardCalc'] as Calculation)
    : 'count'
  const boardCalcProp = numProps.find((p) => p.id === view.options['boardCalcProperty']) ?? numProps[0]

  const headerStat = (colRows: readonly StoredRow[]): string => {
    if (boardCalc === 'count' || !boardCalcProp) return String(colRows.length)
    const val = calculate(boardCalcProp, colRows, boardCalc)
    return calcText(boardCalc, val, boardCalcProp) || '0'
  }

  const moveCard = (rowId: string, groupKey: string, subKey?: string) => {
    if (locked) return
    const values: Record<string, unknown> = {}
    const setMain = valueForGroup(groupProp, groupKey)
    if (setMain) values[groupProp.id] = setMain.value
    if (subKey !== undefined && subGroupProp) {
      const setSub = valueForGroup(subGroupProp, subKey)
      if (setSub) values[subGroupProp.id] = setSub.value
    }
    if (Object.keys(values).length > 0) {
      if (props.onEdit) props.onEdit([{ op: 'updateRow', id: rowId, values }])
      else if (setMain) props.onCell(rowId, groupProp, setMain.value)
    }
  }

  const reorderInList = (colRows: readonly StoredRow[], draggedId: string, targetId: string, below: boolean) => {
    if (locked || !props.onMoveRow) return
    if (!colRows.some((r) => r.id === draggedId)) return
    const target = moveTarget(
      rows.map((r) => r.id),
      draggedId,
      targetId,
      below,
    )
    if (target) props.onMoveRow(target.id, target.before)
  }

  const toggleCol = (key: string) => {
    setCollapsedCols((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const hideColumn = (key: string) => {
    if (locked || !view.group || !props.onEdit) return
    const hidden = view.group.hidden.includes(key) ? view.group.hidden : [...view.group.hidden, key]
    props.onEdit([{ op: 'updateView', id: view.id, changes: { group: { ...view.group, hidden } } }])
  }

  const canAddOptionGroup =
    !locked &&
    Boolean(props.onEdit) &&
    (groupProp.type === 'select' || groupProp.type === 'multi_select' || groupProp.type === 'status')

  const createGroupOption = () => {
    const trimmed = newGroupName.trim().replace(/,/g, ' ')
    if (!trimmed || !canAddOptionGroup) return
    if (groupProp.type !== 'select' && groupProp.type !== 'multi_select' && groupProp.type !== 'status') return
    const id = newId('o')
    const nextOptions = [...groupProp.config.options, { id, name: trimmed, color: 'default' as const }]
    const config =
      groupProp.type === 'status'
        ? {
            ...groupProp.config,
            options: nextOptions,
            groups: groupProp.config.groups.map((g, idx) =>
              idx === 0 ? { ...g, optionIds: [...g.optionIds, id] } : g,
            ),
          }
        : { ...groupProp.config, options: nextOptions }
    props.onEdit?.([{ op: 'setPropertyConfig', id: groupProp.id, config }])
    setNewGroupName('')
    setAddingGroup(false)
  }

  // Horizontal swimlanes when view.subGroup is configured.
  const hasSwimlanes = Boolean(view.subGroup && subGroupProp && groups.some((g) => g.sub && g.sub.length > 0))
  if (hasSwimlanes) {
    const laneKeys: { key: string; label: string }[] = []
    for (const g of groups) {
      for (const s of g.sub ?? []) {
        if (!laneKeys.some((l) => l.key === s.key)) laneKeys.push({ key: s.key, label: s.label })
      }
    }
    return (
      <div className="page-db__board-wrap page-db__board-wrap--lanes">
        <div className="page-db__swimlanes" ref={boardRef}>
          <div className="page-db__swimlane-header-row">
            <div className="page-db__swimlane-corner">{subGroupProp?.name}</div>
            {groups.map((g) => {
              const tint = colorColumns ? groupOptionColor(groupProp, g.key) : null
              return (
                <div key={g.key} className={`page-db__swimlane-colhead${tint ? ` page-db__tint--${tint}` : ''}`}>
                  <span>{g.label || 'No value'}</span>
                  <span className="page-db__muted">{headerStat(g.rows)}</span>
                </div>
              )
            })}
          </div>
          {laneKeys.map((lane) => {
            const laneCollapsed = collapsedLanes.has(lane.key)
            const laneCount = groups.reduce(
              (sum, g) => sum + (g.sub?.find((s) => s.key === lane.key)?.rows.length ?? 0),
              0,
            )
            return (
              <section key={lane.key} className="page-db__swimlane" data-swimlane={lane.key}>
                <header className="page-db__swimlane-head">
                  <button
                    type="button"
                    className="page-db__icon-btn"
                    aria-expanded={!laneCollapsed}
                    aria-label={`${laneCollapsed ? 'Expand' : 'Collapse'} swimlane ${lane.label || 'No value'}`}
                    onClick={() =>
                      setCollapsedLanes((prev) => {
                        const next = new Set(prev)
                        if (next.has(lane.key)) next.delete(lane.key)
                        else next.add(lane.key)
                        return next
                      })
                    }
                  >
                    {laneCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                  </button>
                  <strong>{lane.label || 'No value'}</strong>
                  <span className="page-db__muted">{laneCount}</span>
                </header>
                {laneCollapsed ? null : (
                  <div className="page-db__swimlane-cells">
                    {groups.map((g) => {
                      const cellRows = g.sub?.find((s) => s.key === lane.key)?.rows ?? []
                      const cellKey = `${g.key}\u0000${lane.key}`
                      const tint = colorColumns ? groupOptionColor(groupProp, g.key) : null
                      return (
                        <div
                          key={cellKey}
                          className={`page-db__column page-db__swimlane-cell${over === cellKey ? ' is-over' : ''}${tint ? ` page-db__tint--${tint}` : ''}`}
                          data-group={g.key}
                          data-subgroup={lane.key}
                          onDragOver={(e) => {
                            if (!settable || locked) return
                            e.preventDefault()
                            setOver(cellKey)
                          }}
                          onDragLeave={() => setOver(null)}
                          onDrop={(e) => {
                            e.preventDefault()
                            setOver(null)
                            const id = e.dataTransfer.getData('text/plain')
                            if (id) moveCard(id, g.key, lane.key)
                          }}
                        >
                          {cellRows.map((r) => (
                            <div key={r.id} className="page-db__card-wrap">
                              <Card
                                props={props}
                                row={r}
                                coverProperty={coverProp}
                                coverFit={coverFit}
                                onDropOnCard={(dragged, targetId, below) =>
                                  reorderInList(cellRows, dragged, targetId, below)
                                }
                              />
                            </div>
                          ))}
                          {locked ? null : (
                            <button
                              type="button"
                              className="page-db__link-btn page-db__col-new"
                              onClick={() => {
                                const values: Record<string, unknown> = {}
                                const setMain = valueForGroup(groupProp, g.key)
                                const setSub = subGroupProp ? valueForGroup(subGroupProp, lane.key) : null
                                if (setMain && setMain.value !== null) values[groupProp.id] = setMain.value
                                if (subGroupProp && setSub && setSub.value !== null)
                                  values[subGroupProp.id] = setSub.value
                                props.onAddRowValues?.(values)
                              }}
                            >
                              + New
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="page-db__board-wrap">
      {numProps.length > 0 && !locked ? (
        <div className="page-db__board-bar">
          <Select
            aria-label="Board column calculation"
            value={boardCalc}
            onChange={(e) => props.onViewOptions?.({ ...view.options, boardCalc: e.currentTarget.value })}
          >
            {BOARD_CALCS.map((c) => (
              <option key={c} value={c}>
                Header: {c.slice(0, 1).toUpperCase()}
                {c.slice(1)}
              </option>
            ))}
          </Select>
          {boardCalc !== 'count' ? (
            <Select
              aria-label="Board calculation property"
              value={boardCalcProp?.id ?? ''}
              onChange={(e) => props.onViewOptions?.({ ...view.options, boardCalcProperty: e.currentTarget.value })}
            >
              {numProps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          ) : null}
        </div>
      ) : null}
      <div className="page-db__board" role="list" ref={boardRef}>
        {groups.map((g) => {
          const isCollapsed = collapsedCols.has(g.key)
          const tint = colorColumns ? groupOptionColor(groupProp, g.key) : null
          return (
            <section
              key={g.key}
              role="listitem"
              className={`page-db__column${over === g.key ? ' is-over' : ''}${isCollapsed ? ' is-collapsed' : ''}${tint ? ` page-db__tint--${tint}` : ''}`}
              data-group={g.key}
              aria-label={g.label || 'No value'}
              onDragOver={(e) => {
                if (!settable || locked) return
                e.preventDefault()
                setOver(g.key)
              }}
              onDragLeave={() => {
                setOver(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                setOver(null)
                const id = e.dataTransfer.getData('text/plain')
                if (id && !g.rows.some((r) => r.id === id)) moveCard(id, g.key)
              }}
            >
              <header className="page-db__column-head">
                <button
                  type="button"
                  className="page-db__icon-btn page-db__col-collapse"
                  aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} column ${g.label || 'No value'}`}
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleCol(g.key)}
                >
                  {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                </button>
                <span className="page-db__column-title">{g.label || 'No value'}</span>
                <span className="page-db__muted">{headerStat(g.rows)}</span>
                {!locked && !isCollapsed ? (
                  <button
                    type="button"
                    className="page-db__icon-btn page-db__col-hide"
                    aria-label={`Hide column ${g.label || 'No value'}`}
                    title="Hide group"
                    onClick={() => hideColumn(g.key)}
                  >
                    <EyeOff size={12} />
                  </button>
                ) : null}
              </header>
              {isCollapsed ? null : (
                <>
                  {g.rows.length === 0 && !locked ? <p className="page-db__col-empty">Drop cards here</p> : null}
                  {g.rows.map((r) => (
                    <div key={r.id} className="page-db__card-wrap">
                      <Card
                        props={props}
                        row={r}
                        coverProperty={coverProp}
                        coverFit={coverFit}
                        onDropOnCard={(dragged, targetId, below) => {
                          if (g.rows.some((x) => x.id === dragged)) {
                            reorderInList(g.rows, dragged, targetId, below)
                          } else {
                            moveCard(dragged, g.key)
                          }
                        }}
                      />
                    </div>
                  ))}
                  {locked ? null : (
                    <button
                      type="button"
                      className="page-db__link-btn page-db__col-new"
                      onClick={() => {
                        props.onAddRow(g.key)
                      }}
                    >
                      + New
                    </button>
                  )}
                </>
              )}
            </section>
          )
        })}
        {canAddOptionGroup ? (
          <div className="page-db__column page-db__column--add">
            {addingGroup ? (
              <form
                className="page-db__add-group-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  createGroupOption()
                }}
              >
                <input
                  type="text"
                  className="page-db__input"
                  aria-label="New group name"
                  placeholder="Group name…"
                  autoFocus
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.currentTarget.value)}
                />
                <div className="page-db__actions">
                  <button type="submit" className="page-db__btn page-db__btn--primary" disabled={!newGroupName.trim()}>
                    Add
                  </button>
                  <button
                    type="button"
                    className="page-db__btn"
                    onClick={() => {
                      setAddingGroup(false)
                      setNewGroupName('')
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                className="page-db__link-btn page-db__add-group-btn"
                onClick={() => setAddingGroup(true)}
              >
                <Plus size={14} aria-hidden="true" /> Add group
              </button>
            )}
          </div>
        ) : null}
      </div>
      <span className="page-db__board-fade" data-side="start" hidden={!more.start} aria-hidden="true" />
      <span className="page-db__board-fade" data-side="end" hidden={!more.end} aria-hidden="true" />
    </div>
  )
}

export function GalleryView(props: ViewBodyProps) {
  const { view, rows, groups, locked } = props
  const size =
    view.options['cardSize'] === 'small' || view.options['cardSize'] === 'large' ? view.options['cardSize'] : 'medium'
  const coverProp =
    typeof view.options['cover'] === 'string' && view.options['cover'] ? view.options['cover'] : undefined
  const coverFit = view.options['coverFit'] === 'contain' ? 'contain' : 'cover'
  const manualOrder = !groups && view.sorts.length === 0 && !locked && Boolean(props.onMoveRow)
  const order = rows.map((r) => r.id)

  const list = (rs: readonly StoredRow[], groupKey?: string) => (
    <div className="page-db__gallery" data-size={size}>
      {rs.map((r) => (
        <Card
          key={r.id}
          props={props}
          row={r}
          coverProperty={coverProp}
          coverFit={coverFit}
          labels={view.options['cardLabels'] !== false}
          countHidden={false}
          draggableCard={manualOrder}
          onDropOnCard={
            manualOrder
              ? (dragged, targetId, below) => {
                  const target = moveTarget(order, dragged, targetId, below)
                  if (target) props.onMoveRow?.(target.id, target.before)
                }
              : undefined
          }
        />
      ))}
      {locked ? null : (
        <button type="button" className="page-db__card page-db__gallery-new" onClick={() => props.onAddRow(groupKey)}>
          <Plus size={16} aria-hidden="true" /> New
        </button>
      )}
    </div>
  )
  if (groups)
    return (
      <>
        {groups.map((g) => (
          <section key={g.key}>
            <header className="page-db__column-head">
              {g.label || 'No value'} <span className="page-db__muted">{g.rows.length}</span>
            </header>
            {list(g.rows, g.key)}
          </section>
        ))}
      </>
    )
  return list(rows)
}
