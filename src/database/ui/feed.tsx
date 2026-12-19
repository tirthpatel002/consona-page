import { ChevronDown, ChevronUp, MessageSquare, Send, SmilePlus } from 'lucide-react'
import { useState } from 'react'
import { Popover } from '../../editor/core'
import { isSafeImageUrl } from '../properties'
import { cellValue } from '../query'
import { LOCAL_AUTHOR, type PersonValue, type StoredRow } from '../types'
import { CellDisplay, PersonAvatar } from './cells'
import { formatRelativeTime } from './dateFormat'
import { useDatabaseHost } from './host'
import { colorsFor } from './model'
import { rowIconNode } from './rowIcon'
import type { ViewBodyProps } from './views'

const QUICK_EMOJIS = ['👍', '❤️', '🎉', '🚀', '👀', '💡'] as const

function feedCoverOf(row: StoredRow, schema: ViewBodyProps['schema']): string | null {
  if (row.cover && isSafeImageUrl(row.cover)) return row.cover
  const filesProp = schema.properties.find((p) => p.type === 'files')
  if (!filesProp) return null
  const files = row.values[filesProp.id]
  if (!Array.isArray(files)) return null
  for (const f of files as readonly { url?: string }[]) {
    if (f.url && isSafeImageUrl(f.url)) return f.url
  }
  return null
}

function authorOf(row: StoredRow, schema: ViewBodyProps['schema'], fallbackActor?: PersonValue): PersonValue {
  if (row.createdBy) return row.createdBy
  const personProp = schema.properties.find((p) => p.type === 'person')
  if (personProp) {
    const val = cellValue(personProp, row, fallbackActor) as readonly PersonValue[] | undefined
    if (val && val.length > 0 && val[0]) return val[0]
  }
  return fallbackActor ?? { id: 'local-author', name: LOCAL_AUTHOR }
}

/**
 * Chronological feed layout: shows rows as rich post cards with author, relative timestamp, visible
 * properties, expandable page body preview, emoji reactions, comment trigger, conditional tinting,
 * and an inline quick-post composer at the top.
 */
export function FeedView(props: ViewBodyProps) {
  const { schema, view, rows, columns, locked, readOnly, now } = props
  const host = useDatabaseHost()
  const readMode = Boolean(readOnly || locked)
  const actor: PersonValue = host?.currentActor ?? { id: 'local-author', name: LOCAL_AUTHOR }

  const titleCol = columns.find((c) => c.property.type === 'title') ?? columns[0]
  const summaryProp = schema.properties.find((p) => p.type === 'text')
  const visibleProps = columns.filter(
    (c) =>
      c.visible &&
      c.property.type !== 'title' &&
      c.property.id !== summaryProp?.id &&
      c.property.type !== 'created_by' &&
      c.property.type !== 'created_time' &&
      c.property.type !== 'files',
  )

  // Chronological newest-first by default unless the view declares explicit sorts.
  const orderedRows =
    view.sorts.length > 0
      ? rows
      : [...rows].sort((a, b) => (b.createdAt === a.createdAt ? b.seq - a.seq : b.createdAt - a.createdAt))

  const [draftTitle, setDraftTitle] = useState('')
  const [draftBody, setDraftBody] = useState('')
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [localReactions, setLocalReactions] = useState<Record<string, Record<string, readonly string[]>>>({})
  const [pickerRow, setPickerRow] = useState<string | null>(null)

  const toggleExpand = (rowId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(rowId)) next.delete(rowId)
      else next.add(rowId)
      return next
    })
  }

  const toggleReaction = (row: StoredRow, emoji: string) => {
    if (readOnly) return
    if (props.onEdit) {
      props.onEdit([{ op: 'toggleReaction', id: row.id, emoji, actor: actor.id }])
      return
    }
    setLocalReactions((prev) => {
      const current = prev[row.id] ?? row.reactions ?? {}
      const list = [...(current[emoji] ?? [])]
      const nextList = list.includes(actor.id) ? list.filter((x) => x !== actor.id) : [...list, actor.id]
      const nextRow: Record<string, readonly string[]> = Object.fromEntries(
        Object.entries(current).filter(([k]) => k !== emoji),
      )
      if (nextList.length > 0) nextRow[emoji] = nextList
      return { ...prev, [row.id]: nextRow }
    })
  }

  const submitPost = () => {
    const title = draftTitle.trim()
    if (!title || readMode) return
    const values: Record<string, unknown> = {}
    if (titleCol) values[titleCol.property.id] = title
    if (summaryProp && draftBody.trim()) values[summaryProp.id] = draftBody.trim()
    const ok = props.onAddRowValues?.(values)
    void Promise.resolve(ok).then((created) => {
      if (created !== false) {
        setDraftTitle('')
        setDraftBody('')
      }
    })
  }

  return (
    <div className="page-db__feed" role="feed" aria-label="Database feed">
      {!readMode ? (
        <form
          className="page-db__feed-composer"
          aria-label="New feed post"
          onSubmit={(e) => {
            e.preventDefault()
            submitPost()
          }}
        >
          <div className="page-db__feed-composer-head">
            <PersonAvatar person={actor} />
            <input
              type="text"
              className="page-db__input page-db__feed-composer-title"
              aria-label="New post title"
              placeholder="Share an update…"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.currentTarget.value)}
            />
          </div>
          {summaryProp ? (
            <textarea
              className="page-db__input page-db__feed-composer-body"
              aria-label="New post details"
              placeholder="Add details (optional)…"
              rows={2}
              value={draftBody}
              onChange={(e) => setDraftBody(e.currentTarget.value)}
            />
          ) : null}
          <div className="page-db__feed-composer-foot">
            <button type="submit" className="page-db__btn page-db__btn--primary" disabled={draftTitle.trim() === ''}>
              <Send size={13} aria-hidden="true" /> Post
            </button>
          </div>
        </form>
      ) : null}

      <div className="page-db__feed-stream">
        {orderedRows.map((row) => {
          const storedRow = props.stored?.get(row.id) ?? row
          const colors = colorsFor(schema, view, row, now)
          const author = authorOf(storedRow, schema, host?.currentActor)
          const titleText = titleCol ? String(row.values[titleCol.property.id] ?? '') : ''
          const summaryText = summaryProp ? String(row.values[summaryProp.id] ?? '') : ''
          const cover = feedCoverOf(storedRow, schema)
          const reactions = localReactions[row.id] ?? storedRow.reactions ?? {}
          const reactionEntries = Object.entries(reactions).filter(([, list]) => list.length > 0)
          const isExpanded = expanded.has(row.id)
          const canRenderPage = Boolean(host?.renderRowPage)

          return (
            <article
              key={row.id}
              className={`page-db__feed-card${colors.row ? ` page-db__tint--${colors.row}` : ''}${colors.rowText ? ` page-db__text--${colors.rowText}` : ''}`}
              data-row={row.id}
            >
              <header className="page-db__feed-meta">
                <PersonAvatar person={author} />
                <div className="page-db__feed-author-info">
                  <span className="page-db__feed-author">{author.name}</span>
                  <time
                    className="page-db__feed-time page-db__muted"
                    dateTime={Number.isFinite(row.createdAt) ? new Date(row.createdAt).toISOString() : undefined}
                  >
                    {formatRelativeTime(row.createdAt, now)}
                  </time>
                </div>
              </header>

              <h3 className="page-db__feed-title">
                {storedRow.icon ? (
                  <span className="page-db__row-icon" aria-hidden="true">
                    {rowIconNode(storedRow.icon)}
                  </span>
                ) : null}
                <button type="button" className="page-db__feed-title-btn" onClick={() => props.onOpen(row.id)}>
                  {titleText || 'Untitled'}
                </button>
              </h3>

              {cover ? <img className="page-db__feed-cover" src={cover} alt="" loading="lazy" /> : null}

              {summaryText ? <p className="page-db__feed-summary">{summaryText}</p> : null}

              {visibleProps.length > 0 ? (
                <div className="page-db__feed-props">
                  {visibleProps.map((col) => {
                    const raw = row.values[col.property.id]
                    const richSpans = props.rich?.[col.property.id]?.[row.id]
                    const rollupOriginal = props.rollupOriginals?.[col.property.id]?.[row.id]
                    if (
                      !richSpans &&
                      !rollupOriginal &&
                      (raw === undefined || raw === null || raw === '' || (Array.isArray(raw) && raw.length === 0))
                    )
                      return null
                    const cellTint = colors.cells[col.property.id]
                    return (
                      <span
                        key={col.property.id}
                        className={`page-db__feed-prop${cellTint ? ` page-db__tint--${cellTint}` : ''}`}
                        title={col.property.name}
                      >
                        <CellDisplay
                          property={col.property}
                          row={row}
                          richSpans={richSpans}
                          rollupOriginal={rollupOriginal}
                        />
                      </span>
                    )
                  })}
                </div>
              ) : null}

              {canRenderPage ? (
                <div className="page-db__feed-body-wrap">
                  <button
                    type="button"
                    className="page-db__link-btn page-db__feed-expand"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(row.id)}
                  >
                    {isExpanded ? (
                      <ChevronUp size={13} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={13} aria-hidden="true" />
                    )}
                    {isExpanded ? 'Hide page preview' : 'Show page preview'}
                  </button>
                  {isExpanded ? (
                    <div className="page-db__feed-page-preview">{host?.renderRowPage?.(row.databaseId, row.id)}</div>
                  ) : null}
                </div>
              ) : null}

              <footer className="page-db__feed-foot">
                <div className="page-db__feed-reactions">
                  {reactionEntries.map(([emoji, users]) => {
                    const reacted = users.includes(actor.id)
                    return (
                      <button
                        key={emoji}
                        type="button"
                        className={`page-db__feed-react${reacted ? ' is-active' : ''}`}
                        aria-label={`React with ${emoji} (${String(users.length)})`}
                        aria-pressed={reacted}
                        disabled={readOnly}
                        onClick={() => toggleReaction(storedRow, emoji)}
                      >
                        <span>{emoji}</span>
                        <span>{users.length}</span>
                      </button>
                    )
                  })}
                  {!readOnly ? (
                    <Popover
                      open={pickerRow === row.id}
                      onOpenChange={(open) => setPickerRow(open ? row.id : null)}
                      label="Add reaction"
                      className="page-db__pop-card page-db__react-pop"
                      trigger={({ toggle }) => (
                        <button
                          type="button"
                          className="page-db__feed-react page-db__feed-react-add"
                          aria-label={`Add reaction to ${titleText || 'Untitled'}`}
                          aria-expanded={pickerRow === row.id}
                          onClick={toggle}
                        >
                          <SmilePlus size={13} aria-hidden="true" />
                        </button>
                      )}
                    >
                      <div className="page-db__react-grid">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            className="page-db__react-pick"
                            aria-label={`Toggle ${emoji}`}
                            onClick={() => {
                              toggleReaction(storedRow, emoji)
                              setPickerRow(null)
                            }}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </Popover>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="page-db__link-btn page-db__feed-discuss"
                  onClick={() => props.onOpen(row.id)}
                >
                  <MessageSquare size={13} aria-hidden="true" /> Open
                </button>
              </footer>
            </article>
          )
        })}
      </div>
    </div>
  )
}
