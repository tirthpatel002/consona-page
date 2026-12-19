import { ChevronLeft, ChevronRight, Eye, EyeOff, Image as ImageIcon, Layout, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Popover } from '../../editor/core'
import type { ComputedResult } from '../computed'
import { isSafeImageUrl, propertyType } from '../properties'
import { cellValue } from '../query'
import { newId } from '../schema'
import type {
  OpenPagesIn,
  PageLayoutConfig,
  PageLayoutTab,
  PersonValue,
  Property,
  SelectOption,
  StoredRow,
} from '../types'
import { CellDisplay, CellEditor, RelationCell, type RelationOption } from './cells'
import { nestedDatabaseView, useDatabaseHost } from './host'
import { RowIconMenuItem, rowIconNode } from './rowIcon'
import { Select } from './select'

export interface PeekProps {
  readonly mode: OpenPagesIn
  readonly row: StoredRow
  /** Stored row (holds raw relation ids, cover, icon). Falls back to `row`. */
  readonly storedRow?: StoredRow
  readonly properties: readonly Property[]
  readonly locked?: boolean
  /** The row's page body from the host, when it has one. */
  readonly body?: ReactNode
  readonly titles?: ReadonlyMap<string, string>
  readonly candidates?: Readonly<Record<string, readonly RelationOption[]>>
  readonly errors?: Readonly<Record<string, Readonly<Record<string, string>>>>
  readonly rich?: ComputedResult['rich']
  readonly rollupOriginals?: ComputedResult['rollupOriginals']
  readonly pageLayout?: PageLayoutConfig
  readonly linkDatabases?: readonly {
    readonly id: string
    readonly title: string
    readonly properties: readonly { readonly id: string; readonly name: string }[]
  }[]
  readonly onCell: (property: Property, value: unknown) => void
  readonly onIcon?: (icon: string | null) => void
  readonly onCover?: (cover: string | null) => void
  readonly onRunButton?: (property: Property) => void
  readonly onCreateOption?: (property: Property, options: readonly SelectOption[], value: unknown) => void
  readonly onCreatePerson?: (property: Property, people: readonly PersonValue[], value: readonly PersonValue[]) => void
  readonly onOpenRelated?: (rowId: string) => void
  readonly onCreateRelated?: (property: Property, title: string) => Promise<string | null>
  readonly onUpdatePageLayout?: (layout: PageLayoutConfig) => void
  readonly onPrev?: () => void
  readonly onNext?: () => void
  readonly hasPrev?: boolean
  readonly hasNext?: boolean
  readonly onMode: (mode: OpenPagesIn) => void
  readonly onClose: () => void
}

function isPropertyEmpty(property: Property, row: StoredRow, storedRow: StoredRow): boolean {
  if (property.type === 'button') return false
  if (property.type === 'relation') {
    const ids = (storedRow.values[property.id] as readonly string[] | undefined) ?? []
    return ids.length === 0
  }
  const v = cellValue(property, row)
  if (v === undefined || v === null || v === '') return true
  if (Array.isArray(v) && v.length === 0) return true
  return false
}

/**
 * A row opened as a page: side peek, center peek, or full page inside the block.
 * Supports relation editing, button actions, inline option/person creation, icon & cover editing,
 * Prev/Next row navigation, hiding empty properties, and 2025 Tabbed Database Page Layouts.
 */
export function RowPeek({
  mode,
  row,
  storedRow: givenStored,
  properties,
  locked = false,
  body,
  titles,
  candidates,
  errors,
  rich,
  rollupOriginals,
  pageLayout,
  linkDatabases = [],
  onCell,
  onIcon,
  onCover,
  onRunButton,
  onCreateOption,
  onCreatePerson,
  onOpenRelated,
  onCreateRelated,
  onUpdatePageLayout,
  onPrev,
  onNext,
  hasPrev = false,
  hasNext = false,
  onMode,
  onClose,
}: PeekProps) {
  const host = useDatabaseHost()
  const storedRow = givenStored ?? row
  const [hideEmpty, setHideEmpty] = useState(false)
  const [alwaysHidden, setAlwaysHidden] = useState<ReadonlySet<string>>(new Set())
  const [showHidden, setShowHidden] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)
  const [coverDraft, setCoverDraft] = useState('')
  const [iconMenuOpen, setIconMenuOpen] = useState(false)
  const [layoutOpen, setLayoutOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<string>('content')
  const [newTabLabel, setNewTabLabel] = useState('')
  const [newTabRelation, setNewTabRelation] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && mode !== 'full') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [mode, onClose])

  const title = properties.find((p) => p.type === 'title')
  const rest = properties.filter((p) => p.type !== 'title')
  const pinnedIds = pageLayout?.pinnedProperties ?? []
  const pinnedProps = pinnedIds
    .map((id) => properties.find((p) => p.id === id))
    .filter((p): p is Property => p !== undefined && p.type !== 'title')
  const tabs: readonly PageLayoutTab[] =
    pageLayout?.tabs && pageLayout.tabs.length > 0
      ? pageLayout.tabs
      : [{ id: 'content', label: 'Content', kind: 'content' }]
  const showTabs = tabs.length > 1
  const currentTab = tabs.find((t) => t.id === activeTab) ?? tabs[0]
  const relationProps = properties.filter((p) => p.type === 'relation')

  const hiddenProps = rest.filter((p) => alwaysHidden.has(p.id) || (hideEmpty && isPropertyEmpty(p, row, storedRow)))
  const visibleProps = showHidden ? rest : rest.filter((p) => !hiddenProps.some((h) => h.id === p.id))

  const coverUrl = storedRow.cover && isSafeImageUrl(storedRow.cover) ? storedRow.cover : null
  const Nested = nestedDatabaseView.current

  const renderPropControl = (p: Property) => {
    if (p.type === 'relation') {
      const ids = (storedRow.values[p.id] as readonly string[] | undefined) ?? []
      return (
        <RelationCell
          property={p}
          ids={ids}
          titles={titles ?? new Map()}
          options={candidates?.[p.id] ?? []}
          disabled={locked}
          onOpenRelated={onOpenRelated}
          {...(onCreateRelated && !locked ? { onCreateRelated: (t: string) => onCreateRelated(p, t) } : {})}
          onCommit={(next) => onCell(p, next)}
        />
      )
    }
    if (p.type === 'button') {
      return (
        <button
          type="button"
          className="page-db__btn page-db__btn-cell"
          disabled={locked || p.config.action.length === 0}
          onClick={() => onRunButton?.(p)}
        >
          {p.config.label ?? p.name}
        </button>
      )
    }
    if (p.type === 'formula' || p.type === 'rollup') {
      const err = errors?.[p.id]?.[row.id]
      if (err) {
        return (
          <span className="page-db__error" title={err}>
            Error
          </span>
        )
      }
      const derivedProp: Property = p.type === 'formula' || p.type === 'rollup' ? { ...p, type: 'text', config: {} } : p
      return (
        <CellDisplay
          property={derivedProp}
          row={row}
          richSpans={rich?.[p.id]?.[row.id]}
          rollupOriginal={rollupOriginals?.[p.id]?.[row.id]}
        />
      )
    }
    return (
      <CellEditor
        property={p}
        row={row}
        disabled={locked || propertyType(p.type).readOnly}
        onCommit={(v) => onCell(p, v)}
        {...(onCreateOption && !locked && (p.type === 'select' || p.type === 'multi_select' || p.type === 'status')
          ? { onCreateOption: (opts: readonly SelectOption[], val: unknown) => onCreateOption(p, opts, val) }
          : {})}
        {...(onCreatePerson && !locked && p.type === 'person'
          ? {
              onCreatePerson: (people: readonly PersonValue[], val: readonly PersonValue[]) =>
                onCreatePerson(p, people, val),
            }
          : {})}
      />
    )
  }

  const togglePinned = (propId: string) => {
    if (!onUpdatePageLayout) return
    const nextPinned = pinnedIds.includes(propId) ? pinnedIds.filter((x) => x !== propId) : [...pinnedIds, propId]
    onUpdatePageLayout({ ...pageLayout, pinnedProperties: nextPinned, tabs: pageLayout?.tabs ?? tabs })
  }

  const addLinkedTab = () => {
    if (!onUpdatePageLayout) return
    const rel = relationProps.find((r) => r.id === (newTabRelation || relationProps[0]?.id))
    if (!rel || rel.type !== 'relation') return
    const label = newTabLabel.trim() || rel.name
    const tabId = newId('tab')
    const nextTab: PageLayoutTab = {
      id: tabId,
      label,
      kind: 'linked_view',
      databaseId: rel.config.targetDatabaseId,
      ...(rel.config.reverseId ? { relationProperty: rel.config.reverseId } : {}),
    }
    const baseTabs: readonly PageLayoutTab[] =
      pageLayout?.tabs && pageLayout.tabs.length > 0
        ? pageLayout.tabs
        : [{ id: 'content', label: 'Content', kind: 'content' }]
    onUpdatePageLayout({ ...pageLayout, pinnedProperties: pinnedIds, tabs: [...baseTabs, nextTab] })
    setNewTabLabel('')
    setActiveTab(tabId)
  }

  const removeTab = (tabId: string) => {
    if (!onUpdatePageLayout || tabId === 'content') return
    const nextTabs = tabs.filter((t) => t.id !== tabId)
    onUpdatePageLayout({ ...pageLayout, pinnedProperties: pinnedIds, tabs: nextTabs })
    if (activeTab === tabId) setActiveTab('content')
  }

  const panel = (
    <section
      className={`page-db__peek page-db__peek--${mode}`}
      role="dialog"
      aria-modal={mode === 'center'}
      aria-label="Row page"
    >
      <header className="page-db__peek-bar">
        <span className="page-db__peek-modes" role="group" aria-label="Open as">
          {(['side', 'center', 'full'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`page-db__btn${mode === m ? ' is-active' : ''}`}
              aria-pressed={mode === m}
              onClick={() => {
                onMode(m)
              }}
            >
              {m === 'side' ? 'Side' : m === 'center' ? 'Center' : 'Full'}
            </button>
          ))}
        </span>
        {onPrev || onNext ? (
          <span className="page-db__peek-nav" role="group" aria-label="Row navigation">
            <button
              type="button"
              className="page-db__icon-btn"
              aria-label="Previous row"
              disabled={!hasPrev}
              onClick={onPrev}
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              className="page-db__icon-btn"
              aria-label="Next row"
              disabled={!hasNext}
              onClick={onNext}
            >
              <ChevronRight size={15} />
            </button>
          </span>
        ) : null}
        <span className="page-db__peek-bar-right">
          {!locked && onUpdatePageLayout ? (
            <Popover
              open={layoutOpen}
              onOpenChange={setLayoutOpen}
              label="Customize page layout"
              align="end"
              className="page-db__pop-card page-db__layout-pop"
              trigger={({ toggle }) => (
                <button
                  type="button"
                  className={`page-db__btn${layoutOpen ? ' is-active' : ''}`}
                  aria-expanded={layoutOpen}
                  onClick={toggle}
                >
                  <Layout size={13} aria-hidden="true" /> Layout
                </button>
              )}
            >
              <p className="page-db__pop-title">Page layout</p>
              <div className="page-db__section">Pinned metadata</div>
              <div className="page-db__layout-pins">
                {rest.map((p) => (
                  <label key={p.id} className="page-db__check">
                    <input
                      type="checkbox"
                      aria-label={`Pin ${p.name}`}
                      checked={pinnedIds.includes(p.id)}
                      onChange={() => togglePinned(p.id)}
                    />
                    <span>{p.name}</span>
                  </label>
                ))}
              </div>
              <div className="page-db__section">Page tabs</div>
              <ul className="page-db__layout-tabs-list">
                {tabs.map((t) => (
                  <li key={t.id} className="page-db__layout-tab-item">
                    <span>
                      {t.label}{' '}
                      <small className="page-db__muted">({t.kind === 'content' ? 'Content' : 'Linked view'})</small>
                    </span>
                    {t.kind !== 'content' ? (
                      <button
                        type="button"
                        className="page-db__icon-btn"
                        aria-label={`Remove tab ${t.label}`}
                        onClick={() => removeTab(t.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {relationProps.length > 0 ? (
                <div className="page-db__layout-add-tab">
                  <input
                    type="text"
                    className="page-db__input"
                    aria-label="New tab label"
                    placeholder="Tab label"
                    value={newTabLabel}
                    onChange={(e) => setNewTabLabel(e.currentTarget.value)}
                  />
                  <Select
                    aria-label="Tab relation source"
                    value={newTabRelation || (relationProps[0]?.id ?? '')}
                    onChange={(e) => setNewTabRelation(e.currentTarget.value)}
                  >
                    {relationProps.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                  <button type="button" className="page-db__btn" onClick={addLinkedTab}>
                    <Plus size={13} aria-hidden="true" /> Add linked tab
                  </button>
                </div>
              ) : (
                <p className="page-db__muted">Add a Relation property to create linked view tabs.</p>
              )}
            </Popover>
          ) : null}
          <button type="button" className="page-db__btn" onClick={onClose}>
            {mode === 'full' ? 'Back' : 'Close'}
          </button>
        </span>
      </header>

      <div className="page-db__peek-body" key={row.id}>
        {coverUrl ? (
          <div className="page-db__peek-cover-wrap">
            <img className="page-db__peek-cover" src={coverUrl} alt="" />
            {!locked && onCover ? (
              <button type="button" className="page-db__btn page-db__peek-cover-rm" onClick={() => onCover(null)}>
                Remove cover
              </button>
            ) : null}
          </div>
        ) : null}

        {!locked && (onIcon || onCover) ? (
          <div className="page-db__peek-chrome-actions">
            {onIcon ? (
              <Popover
                open={iconMenuOpen}
                onOpenChange={setIconMenuOpen}
                label="Row icon"
                trigger={({ toggle }) => (
                  <button type="button" className="page-db__link-btn" onClick={toggle}>
                    {storedRow.icon ? 'Change icon' : '+ Add icon'}
                  </button>
                )}
              >
                <RowIconMenuItem
                  icon={storedRow.icon}
                  onPick={(nextIcon) => {
                    setIconMenuOpen(false)
                    onIcon(nextIcon)
                  }}
                />
              </Popover>
            ) : null}
            {onCover ? (
              <Popover
                open={coverOpen}
                onOpenChange={setCoverOpen}
                label="Row cover image"
                trigger={({ toggle }) => (
                  <button type="button" className="page-db__link-btn" onClick={toggle}>
                    <ImageIcon size={12} aria-hidden="true" /> {coverUrl ? 'Change cover' : '+ Add cover'}
                  </button>
                )}
              >
                <form
                  className="page-db__cover-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const trimmed = coverDraft.trim()
                    if (!trimmed) {
                      onCover(null)
                      setCoverOpen(false)
                    } else if (isSafeImageUrl(trimmed)) {
                      onCover(trimmed)
                      setCoverDraft('')
                      setCoverOpen(false)
                    }
                  }}
                >
                  <input
                    type="url"
                    className="page-db__input"
                    aria-label="Cover image URL"
                    placeholder="https://… image URL"
                    value={coverDraft}
                    onChange={(e) => setCoverDraft(e.currentTarget.value)}
                  />
                  <button type="submit" className="page-db__btn page-db__btn--primary">
                    Save cover
                  </button>
                </form>
              </Popover>
            ) : null}
          </div>
        ) : null}

        {title ? (
          <h2 className="page-db__peek-title">
            {storedRow.icon ? (
              <span className="page-db__peek-icon" aria-hidden="true">
                {rowIconNode(storedRow.icon)}
              </span>
            ) : null}
            <CellEditor property={title} row={row} disabled={locked} onCommit={(v) => onCell(title, v)} />
          </h2>
        ) : null}

        {pinnedProps.length > 0 ? (
          <div className="page-db__peek-pinned" aria-label="Pinned properties">
            {pinnedProps.map((p) => (
              <div key={p.id} className="page-db__peek-pinned-item">
                <span className="page-db__muted">{p.name}</span>
                <span>{renderPropControl(p)}</span>
              </div>
            ))}
          </div>
        ) : null}

        {showTabs ? (
          <div className="page-db__peek-tabs" role="tablist" aria-label="Page layout tabs">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={currentTab?.id === tab.id}
                className={`page-db__tab${currentTab?.id === tab.id ? ' is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}

        {currentTab?.kind === 'linked_view' && currentTab.databaseId && Nested && host ? (
          <div className="page-db__peek-linked-tab" role="tabpanel" aria-label={currentTab.label}>
            <Nested
              databaseId={currentTab.databaseId}
              host={host}
              chrome="widget"
              readOnly={locked}
              {...(currentTab.viewId ? { initialViewId: currentTab.viewId } : {})}
              externalFilter={
                currentTab.relationProperty
                  ? {
                      property: currentTab.relationProperty,
                      op: 'contains',
                      value: String(row.values[title?.id ?? 'title'] ?? ''),
                    }
                  : null
              }
            />
          </div>
        ) : (
          <>
            <div className="page-db__peek-props-head">
              <button
                type="button"
                className="page-db__link-btn"
                aria-pressed={hideEmpty}
                onClick={() => setHideEmpty((v) => !v)}
              >
                {hideEmpty ? <Eye size={12} aria-hidden="true" /> : <EyeOff size={12} aria-hidden="true" />}{' '}
                {hideEmpty ? 'Show empty' : 'Hide empty'}
              </button>
            </div>
            <dl className="page-db__peek-props">
              {visibleProps.map((p) => (
                <div key={p.id} className="page-db__peek-prop" data-prop={p.name}>
                  <dt>
                    <span>{p.name}</span>
                    {!locked ? (
                      <button
                        type="button"
                        className="page-db__icon-btn page-db__peek-prop-hide"
                        aria-label={`${alwaysHidden.has(p.id) ? 'Unhide' : 'Always hide'} ${p.name}`}
                        title={alwaysHidden.has(p.id) ? 'Always show' : 'Always hide'}
                        onClick={() =>
                          setAlwaysHidden((prev) => {
                            const next = new Set(prev)
                            if (next.has(p.id)) next.delete(p.id)
                            else next.add(p.id)
                            return next
                          })
                        }
                      >
                        <EyeOff size={11} />
                      </button>
                    ) : null}
                  </dt>
                  <dd>{renderPropControl(p)}</dd>
                </div>
              ))}
            </dl>
            {hiddenProps.length > 0 ? (
              <button
                type="button"
                className="page-db__link-btn page-db__peek-more-props"
                onClick={() => setShowHidden((s) => !s)}
              >
                {showHidden
                  ? 'Hide hidden properties'
                  : `Show ${String(hiddenProps.length)} hidden ${hiddenProps.length === 1 ? 'property' : 'properties'}`}
              </button>
            ) : null}
            {body ? <div className="page-db__peek-page">{body}</div> : null}
          </>
        )}
        {void linkDatabases}
      </div>
    </section>
  )
  if (mode === 'center') {
    return (
      <div
        className="page-db__scrim"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        {panel}
      </div>
    )
  }
  return panel
}
