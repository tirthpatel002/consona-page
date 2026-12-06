import { useState } from 'react'
import type { Property, StoredRow } from '../types'
import { CellDisplay } from './cells'
import type { ViewBodyProps } from './views'
import { Select } from './select'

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
  const extras = props.columns.filter((c) => c.visible && c.property.type !== 'title')
  const text = title ? String(row.values[title.property.id] ?? '') : ''
  const groupProp = props.view.group
    ? props.schema.properties.find((p) => p.id === props.view.group?.property)
    : undefined
  const movable = valueForGroup(groupProp, '') !== null && !props.locked
  return (
    <article
      className="page-db__card"
      data-row={row.id}
      draggable={movable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', row.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
    >
      {cover ? <img className="page-db__card-cover" src={cover} alt="" loading="lazy" /> : null}
      <button
        type="button"
        className="page-db__card-title"
        onClick={() => {
          props.onOpen(row.id)
        }}
      >
        {text || 'Untitled'}
      </button>
      <div className="page-db__card-props">
        {extras.map((c) => {
          if (c.source?.type === 'relation') {
            const ids = (props.stored?.get(row.id)?.values[c.source.id] as readonly string[] | undefined) ?? []
            return ids.length ? (
              <span key={c.property.id} className="page-db__muted" title={c.property.name}>
                {ids.map((id) => props.titles?.get(id) ?? '').join(', ')}
              </span>
            ) : null
          }
          const raw = row.values[c.property.id]
          if (raw === undefined || raw === '' || (Array.isArray(raw) && raw.length === 0)) return null
          if (c.property.type === 'files') return null
          return (
            <span key={c.property.id} className="page-db__card-prop" title={c.property.name}>
              <CellDisplay property={c.property} row={row} />
            </span>
          )
        })}
      </div>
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
              {settable && !locked ? (
                <Select
                  className="page-db__card-move"
                  aria-label={`Move ${String(r.values[props.columns.find((c) => c.property.type === 'title')?.property.id ?? ''] ?? 'card')}`}
                  value={g.key}
                  onChange={(e) => {
                    move(r.id, e.currentTarget.value)
                  }}
                >
                  {groups.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label || 'No value'}
                    </option>
                  ))}
                </Select>
              ) : null}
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
