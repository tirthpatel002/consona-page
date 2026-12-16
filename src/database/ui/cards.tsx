import { useLayoutEffect, useRef, useState } from 'react'
import type { Property, StoredRow } from '../types'
import { CellDisplay } from './cells'
import type { ViewBodyProps } from './views'

/** The value a card takes when it moves into a group, or `undefined` when the property cannot be set by moving. */
export function valueForGroup(property: Property | undefined, key: string): { value: unknown } | null {
  if (!property) return null
  switch (property.type) {
    case 'select':
    case 'status':
      return { value: key === '' ? null : key }
    case 'checkbox':
      return { value: key === 'checked' }
    default:
      return null
  }
}

/** The first image-like file of a files property, as a cover URL. */
export function coverOf(row: StoredRow, propertyId: string | undefined): string | null {
  if (!propertyId) return null
  const files = row.values[propertyId]
  if (!Array.isArray(files)) return null
  for (const f of files as readonly { url?: string; name: string }[]) {
    if (f.url && /^https?:|^data:image\//i.test(f.url)) return f.url
  }
  return null
}

/** Rows of property chips a card shows before the rest are counted. A view can widen or narrow this. */
export const CARD_ROWS = 2

/** The properties a card previews: the view's chosen list and order, or every visible property in column order. */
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
}: {
  readonly props: ViewBodyProps
  readonly row: StoredRow
  readonly cover?: string | null
}) {
  const title = props.columns.find((c) => c.property.type === 'title')
  const text = title ? String(row.values[title.property.id] ?? '') : ''
  const groupProp = props.view.group
    ? props.schema.properties.find((p) => p.id === props.view.group?.property)
    : undefined
  const movable = valueForGroup(groupProp, '') !== null && !props.locked
  const rows = typeof props.view.options['cardRows'] === 'number' ? props.view.options['cardRows'] : CARD_ROWS

  // Every property the card holds, each drawn by its own type renderer. Which of them fit is a layout question,
  // answered after the card is measured, so a narrow card shows fewer chips and a wide one shows more.
  const previews: { id: string; name: string; node: React.ReactNode }[] = []
  for (const c of cardProperties(props)) {
    if (c.property.type === 'title') continue
    // The column already says what the group-by property holds, so the card does not repeat it.
    if (c.property.id === props.view.group?.property || c.property.id === props.view.subGroup?.property) continue
    if (c.source?.type === 'relation') {
      const ids = (props.stored?.get(row.id)?.values[c.source.id] as readonly string[] | undefined) ?? []
      if (!ids.length) continue
      previews.push({
        id: c.property.id,
        name: c.property.name,
        node: <span className="page-db__muted">{ids.map((id) => props.titles?.get(id) ?? '').join(', ')}</span>,
      })
      continue
    }
    const raw = row.values[c.property.id]
    if (raw === undefined || raw === '' || (Array.isArray(raw) && raw.length === 0)) continue
    previews.push({
      id: c.property.id,
      name: c.property.name,
      node: <CellDisplay property={c.property} row={row} />,
    })
  }

  const checked = props.selected.has(row.id)
  const propsRef = useRef<HTMLDivElement | null>(null)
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
      // A chip is hidden when its row is past the rows the card shows, whatever the width did to the wrapping.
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
      className={`page-db__card${checked ? ' page-db__card--selected' : ''}`}
      data-row={row.id}
      draggable={movable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', row.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
    >
      {cover ? <img className="page-db__card-cover" src={cover} alt="" loading="lazy" /> : null}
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
        <button
          type="button"
          className="page-db__card-title"
          onClick={() => {
            props.onOpen(row.id)
          }}
        >
          {text || 'Untitled'}
        </button>
        {clipped.length ? (
          <span className="page-db__card-more" title={clipped.join(', ')}>
            {'\u2026'}
          </span>
        ) : null}
      </div>
      {previews.length ? (
        <div className="page-db__card-body">
          <div className="page-db__card-props" ref={propsRef} style={{ '--card-rows': rows } as React.CSSProperties}>
            {previews.map((p) => (
              <span key={p.id} className="page-db__card-field" data-card-prop={p.name}>
                <span className="page-db__card-label">{p.name}</span>
                <span className="page-db__card-value">{p.node}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  )
}

export function BoardView(props: ViewBodyProps) {
  const { view, schema, groups, locked } = props
  const [over, setOver] = useState<string | null>(null)
  const groupProp = view.group ? schema.properties.find((p) => p.id === view.group?.property) : undefined
  if (!groups || !groupProp) {
    return <p className="page-db__muted">Choose a property to group the board by (Group tab).</p>
  }
  const settable = valueForGroup(groupProp, '') !== null
  const move = (rowId: string, key: string) => {
    const set = valueForGroup(groupProp, key)
    if (set && !locked) props.onCell(rowId, groupProp, set.value)
  }
  return (
    <div className="page-db__board" role="list">
      {groups.map((g) => (
        <section
          key={g.key}
          role="listitem"
          className={`page-db__column${over === g.key ? ' is-over' : ''}`}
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
            if (id) move(id, g.key)
          }}
        >
          <header className="page-db__column-head">
            {g.label || 'No value'} <span className="page-db__muted">{g.rows.length}</span>
          </header>
          {g.rows.length === 0 ? <p className="page-db__col-empty">Drop cards here</p> : null}
          {g.rows.map((r) => (
            <div key={r.id} className="page-db__card-wrap">
              <Card props={props} row={r} />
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
        </section>
      ))}
    </div>
  )
}

export function GalleryView(props: ViewBodyProps) {
  const { view, rows, groups } = props
  const size =
    view.options['cardSize'] === 'small' || view.options['cardSize'] === 'large' ? view.options['cardSize'] : 'medium'
  const coverProp = typeof view.options['cover'] === 'string' ? view.options['cover'] : undefined
  const list = (rs: readonly StoredRow[]) => (
    <div className="page-db__gallery" data-size={size}>
      {rs.map((r) => (
        <Card key={r.id} props={props} row={r} cover={coverOf(props.stored?.get(r.id) ?? r, coverProp)} />
      ))}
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
            {list(g.rows)}
          </section>
        ))}
      </>
    )
  return list(rows)
}
