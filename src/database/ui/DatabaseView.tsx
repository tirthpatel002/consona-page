import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpDown,
  ChevronDown,
  Copy,
  Eye,
  Layers,
  LayoutTemplate,
  ListFilter,
  Lock,
  LockOpen,
  MoreHorizontal,
  Pencil,
  Plus,
  Redo2,
  Search,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Zap,
} from 'lucide-react'
import { VIEW_META } from './viewMeta'
import { formatDateText } from './dateFormat'
import type { DatabaseStep } from '../engine'
import { isHttpUrl } from '../properties'
import { QueryError, queryView } from '../query'
import type {
  DatabaseSchema,
  FilterNode,
  PersonValue,
  Property,
  SelectOption,
  SortRule,
  StoredRow,
  View,
  ViewLayout,
} from '../types'
import { useDatabase, useDatabaseHost, nestedDatabaseView, DatabaseHostProvider, type DatabaseHost } from './host'
import { RowPeek } from './peek'
import { CellEditor } from './cells'
import { AutomationsPanel } from './automations'
import { FeedView } from './feed'
import {
  FilterEditor,
  GroupPanel,
  newCondition,
  type LinkTargets,
  PropertiesPanel,
  SettingsPanel,
  SortPanel,
  TemplatesPanel,
  type PanelProps,
} from './panels'
import { columnsFor, countConditions, OP_LABELS, searchRows } from './model'
import { nestRows, progressOfChildren } from './nestModel'
import { ChartView } from './chart'
import { MapView } from './map'
import { FormView } from './form'
import { DashboardView } from './dashboard'
import { CalendarView } from './calendar'
import { TimelineView } from './timeline'
import { BoardView, valueForGroup, GalleryView } from './cards'
import { ListView, TableView, type ViewBodyProps } from './views'
import './database.css'
import { Select } from './select'
import { Popover } from '../../editor/core'

type PanelName = 'filter' | 'sort' | 'group' | 'props' | 'settings' | 'templates' | 'automations'

/** Layouts this version can draw. */
export const DRAWN_LAYOUTS: readonly ViewLayout[] = [
  'table',
  'list',
  'board',
  'gallery',
  'calendar',
  'timeline',
  'chart',
  'map',
  'form',
  'dashboard',
  'feed',
]
const SEARCH_FROM = 3
const newViewId = (): string => `v${Math.random().toString(36).slice(2, 10)}`
const wallClock = (): number => Date.now()

/** How an applied filter reads in the view bar: "Stage is Design", not a count of one. */
function conditionSummary(node: FilterNode, schema: DatabaseSchema): string {
  if ('and' in node || 'or' in node) {
    const kids = 'and' in node ? node.and : node.or
    if (kids.length === 1) return conditionSummary(kids[0] as FilterNode, schema)
    // Several conditions still name the first one: "2 filters, all" told the reader how many, not what.
    const first = conditionSummary(kids[0] as FilterNode, schema)
    return `${first} + ${String(kids.length - 1)} more`
  }
  const property = schema.properties.find((p) => p.id === node.property)
  const name = property?.name ?? 'Property'
  const op = OP_LABELS[node.op] ?? node.op
  const raw = node.value
  if (raw === undefined || raw === null || raw === '') return `${name} ${op}`
  let value = String(raw)
  if (property && (property.type === 'select' || property.type === 'multi_select' || property.type === 'status')) {
    const option = property.config.options.find((o) => o.id === raw)
    if (option) value = option.name
  }
  // A date reads as a date here too: "Feb 1, 2027", not the stored "2027-02-01".
  if (
    property &&
    (property.type === 'date' || property.type === 'created_time' || property.type === 'last_edited_time')
  ) {
    const shown = formatDateText({ start: value })
    if (shown) value = shown
  }
  return `${name} ${op} ${value}`
}

/**
 * One applied filter or sort, readable without opening a menu, with its own way out. A count ("Filter 1")
 * told the reader something was applied but not what.
 */
function ViewStateChip({
  label,
  onClear,
  mine = false,
}: {
  readonly label: string
  readonly onClear: () => void
  /** True for a filter or sort that is only the reader's until they save it for everyone. */
  readonly mine?: boolean
}) {
  return (
    <span
      className={`page-db__view-chip${mine ? ' is-mine' : ''}`}
      title={mine ? 'Only you see this until you save it for everyone' : undefined}
    >
      <span className="page-db__view-chip-text">{label}</span>
      {mine ? <span className="page-db__view-chip-tag">yours</span> : null}
      <button type="button" className="page-db__view-chip-x" aria-label={`Clear ${label}`} onClick={onClear}>
        ×
      </button>
    </span>
  )
}

export function DatabaseView({
  databaseId,
  host: given,
  initialViewId,
  onViewChange,
  chrome = 'full',
  readOnly = false,
  externalFilter = null,
  externalSearch = '',
}: {
  readonly databaseId: string
  readonly host?: DatabaseHost
  /** A linked view opens on this view and reports the view the reader picks. */
  readonly initialViewId?: string
  readonly onViewChange?: (viewId: string | null) => void
  /** A dashboard tile draws the view's contents only; 'full' is the block as a page shows it. */
  readonly chrome?: 'full' | 'widget'
  /** The page is being read, not edited: no editing affordance is drawn. */
  readonly readOnly?: boolean
  /** Optional external filter ANDed onto the view (from a dashboard filter bar or tabbed row layout). */
  readonly externalFilter?: FilterNode | null
  /** Optional shared search text propagated from a parent dashboard. */
  readonly externalSearch?: string
}) {
  const fromContext = useDatabaseHost()
  const host = given ?? fromContext
  if (!host) return <div className="page-db page-db--missing">No database host is set up.</div>
  return (
    <Loaded
      host={host}
      databaseId={databaseId}
      initialViewId={initialViewId}
      onViewChange={onViewChange}
      chrome={chrome}
      readOnly={readOnly}
      externalFilter={externalFilter}
      externalSearch={externalSearch}
    />
  )
}

interface ConfirmPrompt {
  readonly message: string
  readonly confirmLabel: string
  readonly resolve: (ok: boolean) => void
}

function Loaded({
  host,
  databaseId,
  initialViewId,
  onViewChange,
  chrome = 'full',
  readOnly = false,
  externalFilter = null,
  externalSearch = '',
}: {
  readonly host: DatabaseHost
  readonly databaseId: string
  readonly initialViewId?: string
  readonly onViewChange?: (viewId: string | null) => void
  readonly chrome?: 'full' | 'widget'
  readonly readOnly?: boolean
  readonly externalFilter?: FilterNode | null
  readonly externalSearch?: string
}) {
  const handle = useDatabase(host, databaseId)
  const { state } = handle
  const [viewId, setViewId] = useState<string | null>(initialViewId ?? null)
  const [panel, setPanel] = useState<PanelName | null>(null)
  const [focusedPropertyId, setFocusedPropertyId] = useState<string | null>(null)
  /** The database's own trash, open from its toolbar. Declared here so no early return can skip the hook. */
  const [trashOpen, setTrashOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<string | null>(null)
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false)
  const [addViewOpen, setAddViewOpen] = useState(false)
  const [viewMenu, setViewMenu] = useState(false)
  const [search, setSearch] = useState('')
  const combinedSearch = [search, externalSearch].filter(Boolean).join(' ').trim()
  const searching = combinedSearch !== ''
  const [draftFilter, setDraftFilter] = useState<FilterNode | null>(null)
  const [filterDirty, setFilterDirty] = useState(false)
  const [draftSorts, setDraftSorts] = useState<SortRule[] | null>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [peek, setPeek] = useState<{ rowId: string; mode: 'side' | 'center' | 'full' } | null>(null)
  const [openRows, setOpenRows] = useState<ReadonlySet<string>>(new Set())
  const [renaming, setRenaming] = useState<string | null>(null)
  const [confirmPrompt, setConfirmPrompt] = useState<ConfirmPrompt | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)

  const askConfirm = (message: string, confirmLabel = 'Confirm'): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setConfirmPrompt({ message, confirmLabel, resolve })
    })
  }

  const [links, setLinks] = useState<LinkTargets | undefined>(undefined)
  useEffect(() => {
    if (panel !== 'props' && panel !== 'automations' && !peek) return
    let live = true
    void (async () => {
      const list = await host.store.listDatabases()
      const databases = await Promise.all(
        list.map(async (s) => {
          const full = await host.store.getDatabase(s.id)
          return {
            id: s.id,
            title: full?.schema.title ?? '',
            properties: (full?.schema.properties ?? []).map((x) => ({ id: x.id, name: x.name })),
          }
        }),
      )
      if (live) setLinks({ databases })
    })()
    return () => {
      live = false
    }
  }, [panel, peek, host.store])

  // Scoped Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z undo/redo when focus is inside this DatabaseView (never hijacking prose or text inputs).
  useEffect(() => {
    if (readOnly) return
    const el = rootRef.current
    if (!el) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      if (event.key.toLowerCase() !== 'z') return
      const target = event.target as HTMLElement | null
      if (!target || !el.contains(target)) return
      if (
        target.closest('.ProseMirror, [contenteditable="true"]') ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA'
      ) {
        return
      }
      if (event.shiftKey) {
        if (handle.canRedo) {
          event.preventDefault()
          void handle.redo()
        }
      } else if (handle.canUndo) {
        event.preventDefault()
        void handle.undo()
      }
    }
    el.addEventListener('keydown', onKeyDown)
    return () => {
      el.removeEventListener('keydown', onKeyDown)
    }
  }, [readOnly, handle])

  const selectView = (id: string | null) => {
    setViewId(id)
    onViewChange?.(id)
    setAddViewOpen(false)
    setViewMenu(false)
    setPanel(null)
    setTrashOpen(false)
    setMoreOpen(false)
    setTemplateMenuOpen(false)
    setDraftFilter(null)
    setFilterDirty(false)
    setDraftSorts(null)
    setSelected(new Set())
  }
  const revision = state.status === 'ready' ? state.db.revision : 0
  // The clock for date filters: fixed per stored revision so a render never reads a moving time.
  const now = useMemo(() => (revision >= 0 ? wallClock() : 0), [revision])
  // Relative date filters and the calendar's "today" follow the reader's own clock, not UTC.
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])

  // A strip of views that outgrows the block scrolls; the fade and the arrow say so, so the last view is
  // reachable without guessing that the row can move.
  const tabsRef = useRef<HTMLDivElement>(null)
  const [tabEdges, setTabEdges] = useState({ start: false, end: false })
  const measureTabs = useCallback(() => {
    const el = tabsRef.current
    if (!el) return
    const start = el.scrollLeft > 2
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setTabEdges((was) => (was.start === start && was.end === end ? was : { start, end }))
  }, [])
  // After every render: the strip only exists once the database has loaded, so a one-shot measure runs
  // against the loading placeholder and never sees the overflow.
  useEffect(() => {
    measureTabs()
  })
  useEffect(() => {
    const el = tabsRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measureTabs)
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [measureTabs])
  // The open view has to be findable: the strip can be wider than the window, and the view you opened was the
  // one that scrolled out of sight. Runs on mount and on every view change, so it sits with the other strip
  // hooks rather than below the early returns.
  const viewCount = state.status === 'ready' ? state.db.schema.views.length : 0
  const revealActiveTab = useCallback(() => {
    const el = tabsRef.current
    if (!el) return
    const active = el.querySelector<HTMLElement>('.page-db__tab-wrap.is-active')
    if (!active) return
    const strip = el.getBoundingClientRect()
    const tab = active.getBoundingClientRect()
    if (tab.left >= strip.left && tab.right <= strip.right) return
    el.scrollLeft += tab.left - strip.left - 4
    measureTabs()
  }, [measureTabs])
  useEffect(() => {
    revealActiveTab()
  }, [viewId, viewCount, revealActiveTab])
  // A window that narrows after the view was opened moves the tab out of the strip again, so the reveal runs on
  // resize as well as on mount and on a view change.
  useEffect(() => {
    window.addEventListener('resize', revealActiveTab)
    return () => {
      window.removeEventListener('resize', revealActiveTab)
    }
  }, [revealActiveTab])
  const moveTabs = (direction: 1 | -1) => {
    const el = tabsRef.current
    if (!el) return
    el.scrollBy({ left: direction * Math.max(160, el.clientWidth * 0.7), behavior: 'smooth' })
  }
  if (state.status === 'loading') return <div className="page-db page-db--loading">Loading…</div>
  if (state.status === 'missing') {
    return (
      <div className="page-db page-db--missing" role="alert">
        This database no longer exists.
      </div>
    )
  }

  const { db, rows: storedRows, trashedRows = [], computed } = state
  const titlePropertyId = db.schema.properties.find((property) => property.type === 'title')?.id ?? ''
  const schema = db.schema

  const derived = computed.schema
  const rows = computed.rows
  const storedById = new Map(storedRows.map((r) => [r.id, r]))
  const computedIds = new Set(
    schema.properties.filter((p) => ['formula', 'rollup', 'relation'].includes(p.type)).map((p) => p.id),
  )
  // A page being read draws no editing affordance, so the database behaves as a locked one there.
  const locked = schema.locked || readOnly
  const pinned: View = schema.views.find((v) => v.id === viewId) ?? (schema.views[0] as View)
  // A dashboard tile shows a view's contents; opening on a dashboard would nest one, so a tile falls back to the
  // first view that is not a dashboard.
  const view: View =
    chrome === 'widget' && pinned.layout === 'dashboard'
      ? (schema.views.find((v) => v.layout !== 'dashboard') ?? pinned)
      : pinned
  const edit = (steps: readonly DatabaseStep[]) => {
    if (readOnly) return
    void handle.edit(steps)
  }
  /** Applies view steps and switches to the view they created. */
  const selectAdded = (steps: readonly DatabaseStep[]) => {
    if (readOnly) return
    void handle.edit(steps).then((result) => {
      const id = result.ok ? result.viewIds[result.viewIds.length - 1] : undefined
      if (id) selectView(id)
    })
  }
  const panelProps: PanelProps = { schema, view, locked, edit }
  const selfRelations = schema.properties.filter(
    (p) => p.type === 'relation' && p.config.targetDatabaseId === databaseId && p.config.limitOne,
  )
  const queryProps: PanelProps = { ...panelProps, schema: derived }
  const effective: View = {
    ...view,
    ...(filterDirty ? { filter: draftFilter } : {}),
    ...(draftSorts ? { sorts: draftSorts } : {}),
  }
  let result: ReturnType<typeof queryView>
  let queryProblem: string | null = null
  const searchedRows = searchRows(derived, rows, combinedSearch)
  try {
    result = queryView(derived, searchedRows, effective, { now, timeZone }, externalFilter)
  } catch (error) {
    if (externalFilter) {
      // External filter from a dashboard may name a property not present in this database; fall back cleanly.
      try {
        result = queryView(derived, searchedRows, effective, { now, timeZone })
      } catch (inner) {
        queryProblem = inner instanceof QueryError ? inner.message : 'This view could not be shown.'
        result = queryView(derived, [], { ...effective, filter: null, group: null, subGroup: null }, { now, timeZone })
      }
    } else {
      queryProblem = error instanceof QueryError ? error.message : 'This view could not be shown.'
      result = queryView(derived, [], { ...effective, filter: null, group: null, subGroup: null }, { now, timeZone })
    }
  }
  const columns = columnsFor(derived, view).map((c) => {
    const source = schema.properties.find((p) => p.id === c.property.id)
    return source && computedIds.has(source.id) ? { ...c, source } : c
  })
  const subProp = typeof view.options['subItems'] === 'string' ? view.options['subItems'] : ''
  const subRel = schema.properties.find((p) => p.id === subProp && p.type === 'relation')
  const parentOf = (r: StoredRow) =>
    (storedById.get(r.id)?.values[subRel?.id ?? ''] as readonly string[] | undefined)?.[0]
  const nesting =
    subRel && !result.groups && (view.layout === 'table' || view.layout === 'list')
      ? nestRows(result.rows, parentOf, openRows)
      : null
  const childCounts = new Map<string, number>()
  if (nesting && subRel) {
    for (const r of result.rows) {
      const p = parentOf(r)
      if (p) childCounts.set(p, (childCounts.get(p) ?? 0) + 1)
    }
  }
  const statusForProgress = schema.properties.find((p) => p.type === 'status')
  const checkForProgress = schema.properties.find((p) => p.type === 'checkbox')
  const childProgress =
    nesting && subRel && (statusForProgress || checkForProgress)
      ? progressOfChildren(result.rows, parentOf, (r) => {
          if (statusForProgress && statusForProgress.type === 'status') {
            const complete =
              statusForProgress.config.groups.find((g) => g.id === 'complete') ??
              statusForProgress.config.groups[statusForProgress.config.groups.length - 1]
            const v = r.values[statusForProgress.id]
            return typeof v === 'string' && Boolean(complete?.optionIds.includes(v))
          }
          return checkForProgress ? r.values[checkForProgress.id] === true : false
        })
      : undefined
  const shownRows = nesting ? nesting.rows : result.rows
  const filterTree = filterDirty ? draftFilter : view.filter
  const filterCount = countConditions(filterTree)
  /** The sorts actually applied: a personal set replaces the saved one until it is saved or reset. */
  const sortsShown = draftSorts ?? view.sorts
  const peekRow = peek ? rows.find((r) => r.id === peek.rowId) : undefined
  const peekIndex = peek ? shownRows.findIndex((r) => r.id === peek.rowId) : -1

  // The message belongs where the first row would be, inside the table's body, so the reader sees one table
  // with a reason in it: header, message, New page row, count. Floating it under the table read as a note
  // about an empty box rather than as the table's own state.
  const emptyNode =
    shownRows.length === 0 ? (
      <div className="page-db__empty">
        <p className="page-db__empty-title">
          {rows.length === 0
            ? 'Nothing here yet'
            : searching
              ? 'No rows match your search'
              : 'No rows match these filters'}
        </p>
        <p className="page-db__muted">
          {rows.length === 0
            ? 'No rows yet. Use New to add one, or start from a template.'
            : searching
              ? 'Try a shorter search, or clear it to see everything again.'
              : 'Try removing a filter to see everything again.'}
        </p>
      </div>
    ) : undefined

  const runButtonForRow = (rowId: string, property: Property) => {
    if (readOnly) return
    void host.engine.runButton(databaseId, rowId, property.id, {
      confirm: (message) => askConfirm(message, 'Run'),
      openPage: (pageId) => {
        if (storedRows.some((r) => r.id === pageId)) setPeek({ rowId: pageId, mode: 'side' })
        else host.openRowPage?.(databaseId, pageId)
      },
      openUrl: (url) => {
        if (isHttpUrl(url)) window.open(url, '_blank', 'noopener,noreferrer')
      },
      ...(host.runExternalAction ? { external: host.runExternalAction } : {}),
    })
  }

  const createRelatedRow = async (relationProp: Property, title: string): Promise<string | null> => {
    if (readOnly || relationProp.type !== 'relation') return null
    const targetDb = await host.store.getDatabase(relationProp.config.targetDatabaseId)
    const targetTitle = targetDb?.schema.properties.find((p) => p.type === 'title')?.id ?? 'title'
    const res = await host.engine.edit(relationProp.config.targetDatabaseId, {
      steps: [{ op: 'addRow', values: { [targetTitle]: title } }],
      ...(host.currentActor ? { actor: host.currentActor } : {}),
    })
    return res.ok ? (res.rowsAdded[0] ?? null) : null
  }

  const bodyProps: ViewBodyProps = {
    empty: emptyNode,
    schema: derived,
    timeZone,
    onEdit: edit,
    onMoreProperties: () => {
      setFocusedPropertyId(null)
      setPanel('props')
    },
    onEditProperty: (propertyId: string) => {
      setFocusedPropertyId(propertyId)
      setPanel('props')
    },
    onFilterBy: (property: Property) => {
      const cond = newCondition(property)
      const current = filterTree
      const next: FilterNode = !current
        ? { and: [cond] }
        : 'and' in current
          ? { and: [...current.and, cond] }
          : { and: [current, cond] }
      setDraftFilter(next)
      setFilterDirty(true)
      setPanel('filter')
    },
    onQuickFilter: (propertyId: string, value: string) => {
      setDraftFilter({ property: propertyId, op: 'equals', value })
      setFilterDirty(true)
    },
    onCreateRelated: createRelatedRow,
    stored: storedById,
    nest:
      nesting && subRel
        ? {
            depth: nesting.depth,
            parents: nesting.parents,
            expanded: openRows,
            childCounts,
            progress: childProgress,
            toggle: (id: string) => {
              const next = new Set(openRows)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              setOpenRows(next)
            },
            addChild: (id: string) => {
              setOpenRows(new Set([...openRows, id]))
              edit([{ op: 'addRow', values: { [subRel.id]: [id] } }])
            },
            reparent: (childId: string, parentId: string | null) => {
              if (childId === parentId) return
              if (parentId) setOpenRows(new Set([...openRows, parentId]))
              edit([{ op: 'updateRow', id: childId, values: { [subRel.id]: parentId ? [parentId] : [] } }])
            },
          }
        : undefined,
    titles: computed.titles,
    candidates: computed.candidates,
    errors: computed.errors,
    rich: computed.rich,
    rollupOriginals: computed.rollupOriginals,
    view,
    rows: shownRows,
    groups: result.groups,
    columns,
    calculations: result.calculations,
    locked,
    readOnly,
    now,
    selected,
    onSelect: (id, on) => {
      setSelected((was) => {
        const next = new Set(was)
        if (on) next.add(id)
        else next.delete(id)
        return next
      })
    },
    onSelectMany: (ids, on) => {
      setSelected((was) => {
        const next = new Set(was)
        for (const id of ids) {
          if (on) next.add(id)
          else next.delete(id)
        }
        return next
      })
    },
    onOpen: (id) => {
      if (view.openPagesIn === 'full' && host.openRowPage) host.openRowPage(databaseId, id)
      else setPeek({ rowId: id, mode: view.openPagesIn })
    },
    onDelete: (id) => {
      if (readOnly) return
      void askConfirm('Move this row to the trash? You can restore it from the database Trash.', 'Move to trash').then(
        (ok) => {
          if (ok) edit([{ op: 'deleteRow', id }])
        },
      )
    },
    onCell: (rowId, property, value) => {
      if (readOnly) return
      if (computedIds.has(property.id) && property.type !== 'relation') return
      edit([{ op: 'updateRow', id: rowId, values: { [property.id]: value } }])
    },
    onColumns: (cols) => {
      edit([{ op: 'updateView', id: view.id, changes: { columns: cols } }])
    },
    onCalc: (propertyId, fn) => {
      edit([{ op: 'updateView', id: view.id, changes: { calculations: { ...view.calculations, [propertyId]: fn } } }])
    },
    onMoveRow: (id: string, before: string | null) => {
      edit([{ op: 'moveRow', id, before }])
    },
    onAddRowValues: async (values) => {
      if (readOnly) return false
      const res = await handle.edit([{ op: 'addRow', values }])
      return res.ok
    },
    onRunButton: runButtonForRow,
    onViewOptions: (options) => {
      edit([{ op: 'updateView', id: view.id, changes: { options } }])
    },
    onAddRow: (group) => {
      const rule = view.group
      const prop = rule ? schema.properties.find((p) => p.id === rule.property) : undefined
      const set = prop && group !== undefined ? valueForGroup(prop, group) : null
      edit([
        {
          op: 'addRow',
          ...(prop && set && set.value !== null ? { values: { [prop.id]: set.value } } : {}),
        },
      ])
    },
  }
  const Body =
    view.layout === 'list'
      ? ListView
      : view.layout === 'board'
        ? BoardView
        : view.layout === 'gallery'
          ? GalleryView
          : view.layout === 'calendar'
            ? CalendarView
            : view.layout === 'timeline'
              ? TimelineView
              : view.layout === 'chart'
                ? ChartView
                : view.layout === 'map'
                  ? MapView
                  : view.layout === 'form'
                    ? FormView
                    : view.layout === 'dashboard'
                      ? DashboardView
                      : view.layout === 'feed'
                        ? FeedView
                        : TableView

  const panelBody = (name: PanelName) => (
    <>
      {name === 'filter' ? (
        <>
          <FilterEditor
            schema={derived}
            filter={filterTree}
            onChange={(next) => {
              setDraftFilter(next)
              setFilterDirty(true)
            }}
          />
          {filterDirty ? (
            <div className="page-db__actions">
              <button
                type="button"
                className="page-db__btn"
                disabled={locked}
                title={locked ? 'Unlock the database to save for everyone' : undefined}
                onClick={() => {
                  edit([{ op: 'updateView', id: view.id, changes: { filter: draftFilter } }])
                  setFilterDirty(false)
                }}
              >
                Save for everyone
              </button>
              <button
                type="button"
                className="page-db__btn"
                onClick={() => {
                  setDraftFilter(null)
                  setFilterDirty(false)
                }}
              >
                Reset
              </button>
              <span className="page-db__muted">Only you see this filter until you save it.</span>
            </div>
          ) : null}
        </>
      ) : null}
      {name === 'sort' ? (
        <>
          <SortPanel schema={derived} sorts={draftSorts ?? view.sorts} onChange={setDraftSorts} />
          {draftSorts ? (
            <div className="page-db__actions">
              <button
                type="button"
                className="page-db__btn"
                disabled={locked}
                onClick={() => {
                  edit([{ op: 'updateView', id: view.id, changes: { sorts: draftSorts } }])
                  setDraftSorts(null)
                }}
              >
                Save for everyone
              </button>
              <button
                type="button"
                className="page-db__btn"
                onClick={() => {
                  setDraftSorts(null)
                }}
              >
                Reset
              </button>
            </div>
          ) : null}
        </>
      ) : null}
      {name === 'group' ? <GroupPanel {...queryProps} rows={rows} /> : null}
      {name === 'props' ? (
        <PropertiesPanel {...panelProps} links={links} focusedPropertyId={focusedPropertyId} sampleRow={rows[0]} />
      ) : null}
      {name === 'settings' ? (
        <SettingsPanel {...panelProps} databaseId={databaseId} selfRelations={selfRelations} exportRows={rows} />
      ) : null}
      {name === 'templates' ? <TemplatesPanel {...panelProps} onEditValues={(id) => setEditingTemplate(id)} /> : null}
      {name === 'automations' ? (
        <AutomationsPanel
          schema={schema}
          locked={locked}
          edit={edit}
          databases={links?.databases ?? []}
          onRunAutomation={(automationId) => {
            void host.engine.runAutomation(databaseId, automationId, {
              confirm: (message) => askConfirm(message, 'Run'),
              openUrl: (url) => {
                if (isHttpUrl(url)) window.open(url, '_blank', 'noopener,noreferrer')
              },
              ...(host.runExternalAction ? { external: host.runExternalAction } : {}),
            })
          }}
        />
      ) : null}
    </>
  )
  const tab = (label: string, name: PanelName, icon: ReactNode, badge?: number, iconOnly = false) => (
    <Popover
      open={panel === name}
      onOpenChange={(open) => {
        setPanel(open ? name : null)
      }}
      label={`${label} settings`}
      className={`page-db__pop-card--${name}`}
      trigger={({ toggle }) => (
        <button
          type="button"
          className={`page-db__tool${panel === name ? ' is-active' : ''}${badge ? ' has-badge' : ''}`}
          aria-expanded={panel === name}
          aria-label={iconOnly ? label : undefined}
          title={label}
          onClick={toggle}
        >
          {icon}
          {iconOnly ? null : <span className="page-db__tool-text">{label}</span>}
          {badge ? <span className="page-db__badge">{badge}</span> : null}
        </button>
      )}
    >
      {panelBody(name)}
    </Popover>
  )

  return (
    <div ref={rootRef} className="page-db" data-database={databaseId} data-layout={view.layout} data-chrome={chrome}>
      {schema.showTitle === false ? null : (
        <div className="page-db__head">
          <div className="page-db__head-row">
            {schema.icon || !locked ? (
              <input
                className="page-db__db-icon"
                aria-label="Database icon"
                placeholder="+"
                maxLength={4}
                defaultValue={schema.icon ?? ''}
                key={`i:${String(db.revision)}`}
                disabled={locked}
                title="Database icon"
                onBlur={(e) => {
                  const icon = e.currentTarget.value.trim() || null
                  if (icon !== (schema.icon ?? null)) edit([{ op: 'updateDatabase', changes: { icon } }])
                }}
              />
            ) : null}
            <input
              className="page-db__title"
              aria-label="Database title"
              placeholder="Name this database"
              defaultValue={schema.title}
              key={`t:${String(db.revision)}`}
              disabled={locked}
              onBlur={(e) => {
                if (e.currentTarget.value !== schema.title) edit([{ op: 'setTitle', title: e.currentTarget.value }])
              }}
            />
          </div>
          {schema.description || !locked ? (
            <input
              className="page-db__description"
              aria-label="Database description"
              placeholder={locked ? '' : 'Add a description…'}
              defaultValue={schema.description ?? ''}
              key={`d:${String(db.revision)}`}
              disabled={locked}
              onBlur={(e) => {
                const desc = e.currentTarget.value.trim()
                if (desc !== (schema.description ?? ''))
                  edit([{ op: 'updateDatabase', changes: { description: desc } }])
              }}
            />
          ) : null}
        </div>
      )}

      <div className="page-db__tabs-row">
        <button
          type="button"
          className="page-db__tabs-move"
          aria-label="Earlier views"
          hidden={!tabEdges.start}
          onClick={() => moveTabs(-1)}
        >
          ‹
        </button>
        <div
          className="page-db__tabs"
          role="tablist"
          aria-label="Views"
          ref={tabsRef}
          onScroll={() => {
            measureTabs()
            if (addViewOpen) setAddViewOpen(false)
            if (viewMenu) setViewMenu(false)
          }}
        >
          {schema.views.map((v, i) =>
            renaming === v.id ? (
              <input
                key={v.id}
                className="page-db__input page-db__tab-input"
                aria-label="View name"
                defaultValue={v.name}
                autoFocus
                onFocus={(e) => {
                  e.currentTarget.select()
                }}
                onBlur={(e) => {
                  const name = e.currentTarget.value.trim()
                  setRenaming(null)
                  if (name && name !== v.name) edit([{ op: 'updateView', id: v.id, changes: { name } }])
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') {
                    e.currentTarget.value = v.name
                    e.currentTarget.blur()
                  }
                }}
              />
            ) : (
              <span key={v.id} className={`page-db__tab-wrap${v.id === view.id ? ' is-active' : ''}`}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={v.id === view.id}
                  className={`page-db__tab${v.id === view.id ? ' is-active' : ''}`}
                  onClick={() => {
                    selectView(v.id)
                  }}
                  onDoubleClick={() => {
                    if (!locked) setRenaming(v.id)
                  }}
                  onKeyDown={(e) => {
                    if (locked || !e.altKey) return
                    if (e.key === 'ArrowLeft' && i > 0) edit([{ op: 'reorderView', id: v.id, toIndex: i - 1 }])
                    if (e.key === 'ArrowRight' && i < schema.views.length - 1)
                      edit([{ op: 'reorderView', id: v.id, toIndex: i + 1 }])
                  }}
                >
                  <span className="page-db__tab-icon" aria-hidden="true">
                    {VIEW_META[v.layout].icon}
                  </span>
                  {v.name}
                </button>
                {v.id === view.id && !locked ? (
                  <Popover
                    open={viewMenu}
                    onOpenChange={setViewMenu}
                    label="View options"
                    closeOnScroll
                    trigger={({ toggle }) => (
                      <button
                        type="button"
                        className="page-db__icon-btn page-db__tab-more"
                        aria-label="View options"
                        aria-expanded={viewMenu}
                        onClick={toggle}
                      >
                        <ChevronDown size={14} />
                      </button>
                    )}
                  >
                    <ul className="page-db__menu" role="menu">
                      <li>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setViewMenu(false)
                            setRenaming(v.id)
                          }}
                        >
                          <Pencil size={15} /> Rename
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setViewMenu(false)
                            selectAdded([{ op: 'duplicateView', id: view.id }])
                          }}
                        >
                          <Copy size={15} /> Duplicate view
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          role="menuitem"
                          className="is-danger"
                          disabled={schema.views.length < 2}
                          onClick={() => {
                            setViewMenu(false)
                            edit([{ op: 'removeView', id: view.id }])
                            selectView(null)
                          }}
                        >
                          <Trash2 size={15} /> Delete view
                        </button>
                      </li>
                    </ul>
                  </Popover>
                ) : null}
              </span>
            ),
          )}
          {locked ? null : (
            <Popover
              open={addViewOpen}
              onOpenChange={setAddViewOpen}
              label="New view"
              closeOnScroll
              trigger={({ toggle }) => (
                <button
                  type="button"
                  className="page-db__tab page-db__tab--add"
                  aria-label="Add a view"
                  aria-expanded={addViewOpen}
                  onClick={toggle}
                >
                  <Plus size={15} /> <span className="page-db__tab-add-text">Add view</span>
                </button>
              )}
            >
              <p className="page-db__pop-title">Choose how to see this data</p>
              <ul className="page-db__menu page-db__menu--rich" role="menu">
                {DRAWN_LAYOUTS.map((layout) => (
                  <li key={layout}>
                    <button
                      type="button"
                      role="menuitem"
                      aria-label={`Add ${layout} view`}
                      onClick={() => {
                        setAddViewOpen(false)
                        if (layout === 'board') {
                          const by = schema.properties.find((p) => p.type === 'status' || p.type === 'select')
                          const id = newViewId()
                          selectAdded([
                            { op: 'addView', layout, id },
                            ...(by
                              ? [
                                  {
                                    op: 'updateView' as const,
                                    id,
                                    changes: { group: { property: by.id, hideEmpty: false, order: [], hidden: [] } },
                                  },
                                ]
                              : []),
                          ])
                        } else selectAdded([{ op: 'addView', layout }])
                      }}
                    >
                      <span className="page-db__menu-icon">{VIEW_META[layout].icon}</span>
                      <span className="page-db__menu-text">
                        <strong>{VIEW_META[layout].name}</strong>
                        <small>{VIEW_META[layout].blurb}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Popover>
          )}
        </div>
        <span className="page-db__tabs-fade" aria-hidden="true" hidden={!tabEdges.end} />
        <button
          type="button"
          className="page-db__tabs-move"
          aria-label="More views"
          hidden={!tabEdges.end}
          onClick={() => moveTabs(1)}
        >
          ›
        </button>
      </div>

      <div className="page-db__toolbar" role="toolbar" aria-label="Database tools">
        {tab('Filter', 'filter', <ListFilter size={15} />, filterCount || 0)}
        {tab('Sort', 'sort', <ArrowUpDown size={15} />, (draftSorts ?? view.sorts).length)}
        {tab('Group', 'group', <Layers size={15} />, view.group ? 1 : 0)}
        {tab('Properties', 'props', <Eye size={15} />, undefined, true)}
        {tab('View settings', 'settings', <SlidersHorizontal size={15} />, undefined, true)}
        {readOnly
          ? null
          : tab('Templates', 'templates', <LayoutTemplate size={15} />, schema.templates.length || undefined, true)}
        {readOnly
          ? null
          : tab('Automations', 'automations', <Zap size={15} />, schema.automations.length || undefined, true)}
        {readOnly ? null : (
          <span className="page-db__history" role="group" aria-label="Undo and redo">
            <button
              type="button"
              className="page-db__icon-btn"
              aria-label="Undo"
              title="Undo (Ctrl/Cmd+Z)"
              disabled={!handle.canUndo}
              onClick={() => {
                void handle.undo()
              }}
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              className="page-db__icon-btn"
              aria-label="Redo"
              title="Redo (Ctrl/Cmd+Shift+Z)"
              disabled={!handle.canRedo}
              onClick={() => {
                void handle.redo()
              }}
            >
              <Redo2 size={14} />
            </button>
          </span>
        )}
        <span className="page-db__toolbar-spacer" />
        {rows.length >= SEARCH_FROM ? (
          <span className="page-db__search-wrap">
            <Search size={14} aria-hidden="true" />
            <input
              className="page-db__search"
              type="search"
              aria-label="Search rows"
              placeholder="Search"
              value={search}
              onChange={(e) => {
                setSearch(e.currentTarget.value)
              }}
            />
          </span>
        ) : null}
        {readOnly ? null : (
          <Popover
            open={trashOpen}
            onOpenChange={setTrashOpen}
            label="Trash"
            align="end"
            trigger={({ toggle }) => (
              <button
                type="button"
                className="page-db__icon-btn"
                aria-label={`Trash, ${String(trashedRows.length)} ${trashedRows.length === 1 ? 'row' : 'rows'}`}
                title={`Trash (${String(trashedRows.length)})`}
                aria-expanded={trashOpen}
                onClick={toggle}
              >
                <Trash2 size={15} />
                {trashedRows.length > 0 ? <span className="page-db__badge">{trashedRows.length}</span> : null}
              </button>
            )}
          >
            <p className="page-db__pop-title">{`Trash · ${String(trashedRows.length)} ${trashedRows.length === 1 ? 'row' : 'rows'}`}</p>
            {trashedRows.length === 0 ? (
              <p className="page-db__muted">
                The trash is empty. A row you move to the trash stays here until you delete it for good.
              </p>
            ) : (
              <ul className="page-db__trash-list">
                {trashedRows.map((row) => (
                  <li key={row.id} className="page-db__trash-row">
                    <span className="page-db__trash-title">
                      {String(row.values[titlePropertyId] ?? '') || 'Untitled'}
                    </span>
                    <button
                      type="button"
                      className="page-db__btn"
                      onClick={() => {
                        edit([{ op: 'restoreRow', id: row.id }])
                      }}
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      className="page-db__btn page-db__btn--danger"
                      onClick={() => {
                        if (readOnly) return
                        void askConfirm(
                          'Delete this row for good? Its values and its page are removed, and this cannot be undone.',
                          'Delete forever',
                        ).then((ok) => {
                          if (!ok) return
                          void handle.edit([{ op: 'deleteRowForever', id: row.id }]).then((result) => {
                            if (result.ok) void host.deleteRowPage?.(databaseId, row.id)
                          })
                        })
                      }}
                    >
                      Delete forever
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Popover>
        )}
        {readOnly ? null : (
          <button
            type="button"
            className={`page-db__icon-btn page-db__lock${locked ? ' is-active' : ''}`}
            aria-pressed={locked}
            aria-label={locked ? 'Unlock this database' : 'Lock this database'}
            title={locked ? 'Locked: click to allow edits' : 'Lock to prevent edits'}
            onClick={() => {
              edit([{ op: 'lock', locked: !locked }])
            }}
          >
            {locked ? <Lock size={15} /> : <LockOpen size={15} />}
          </button>
        )}
        {/* Narrow widths fold the search and the lock in here, so the row stays one line and New keeps its place. */}
        <Popover
          open={moreOpen}
          onOpenChange={setMoreOpen}
          label="More tools"
          align="end"
          trigger={({ toggle }) => (
            <button
              type="button"
              className="page-db__icon-btn page-db__toolbar-more"
              aria-label="More tools"
              aria-expanded={moreOpen}
              title="More tools"
              onClick={toggle}
            >
              <MoreHorizontal size={15} />
            </button>
          )}
        >
          <p className="page-db__pop-title">More tools</p>
          <span className="page-db__search-wrap">
            <Search size={14} aria-hidden="true" />
            <input
              className="page-db__search"
              type="search"
              aria-label="Search rows from the tools menu"
              placeholder="Search"
              value={search}
              onChange={(e) => {
                setSearch(e.currentTarget.value)
              }}
            />
          </span>
          {readOnly ? null : (
            <>
              <div className="page-db__more-row">
                <button
                  type="button"
                  className="page-db__btn"
                  disabled={!handle.canUndo}
                  onClick={() => {
                    void handle.undo()
                    setMoreOpen(false)
                  }}
                >
                  Undo
                </button>
                <button
                  type="button"
                  className="page-db__btn"
                  disabled={!handle.canRedo}
                  onClick={() => {
                    void handle.redo()
                    setMoreOpen(false)
                  }}
                >
                  Redo
                </button>
              </div>
              <button
                type="button"
                className="page-db__btn"
                onClick={() => {
                  edit([{ op: 'lock', locked: !locked }])
                  setMoreOpen(false)
                }}
              >
                {locked ? 'Unlock this database' : 'Lock this database'}
              </button>
            </>
          )}
        </Popover>
        {readOnly ? null : (
          <div className="page-db__new">
            <button
              type="button"
              className="page-db__btn page-db__btn--primary"
              onClick={() => {
                const defaultTpl = schema.templates.find((t) => t.isDefault)
                if (defaultTpl) {
                  void (async () => {
                    const made = await host.engine.instantiateTemplate(databaseId, defaultTpl.id, host.currentActor)
                    if (made.ok && made.rowId) await host.copyPageContent?.(defaultTpl.id, made.rowId)
                  })()
                } else {
                  edit([{ op: 'addRow' }])
                }
              }}
            >
              New
            </button>
            {schema.templates.length > 0 ? (
              <Popover
                open={templateMenuOpen}
                onOpenChange={setTemplateMenuOpen}
                label="New from a template"
                align="end"
                trigger={({ toggle }) => (
                  <button
                    type="button"
                    className="page-db__btn page-db__btn--primary page-db__btn--split"
                    aria-label="New from a template"
                    onClick={toggle}
                  >
                    <ChevronDown size={14} />
                  </button>
                )}
              >
                <p className="page-db__pop-title">New from a template</p>
                <ul className="page-db__menu" role="menu">
                  {schema.templates.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setTemplateMenuOpen(false)
                          if (readOnly) return
                          void (async () => {
                            const made = await host.engine.instantiateTemplate(databaseId, t.id, host.currentActor)
                            if (made.ok && made.rowId) await host.copyPageContent?.(t.id, made.rowId)
                          })()
                        }}
                      >
                        <LayoutTemplate size={15} /> {t.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </Popover>
            ) : null}
          </div>
        )}
      </div>
      {filterTree || sortsShown.length > 0 ? (
        <div className="page-db__chips-row">
          {filterTree ? (
            <ViewStateChip
              label={conditionSummary(filterTree, schema)}
              mine={filterDirty}
              onClear={() => {
                if (filterDirty) {
                  // A filter that was never saved is the reader's own: clearing it puts the view back, it does
                  // not touch what everyone else sees.
                  setDraftFilter(null)
                  setFilterDirty(false)
                  return
                }
                edit([{ op: 'updateView', id: view.id, changes: { filter: null } }])
              }}
            />
          ) : null}
          {sortsShown.map((rule) => {
            const name = schema.properties.find((p) => p.id === rule.property)?.name ?? 'Property'
            return (
              <ViewStateChip
                key={rule.property}
                label={`${name} ${rule.direction === 'asc' ? 'ascending' : 'descending'}`}
                mine={draftSorts !== null}
                onClear={() => {
                  if (draftSorts !== null) {
                    const next = draftSorts.filter((x) => x.property !== rule.property)
                    setDraftSorts(next.length ? next : null)
                    return
                  }
                  edit([
                    {
                      op: 'updateView',
                      id: view.id,
                      changes: { sorts: view.sorts.filter((x) => x.property !== rule.property) },
                    },
                  ])
                }}
              />
            )
          })}
        </div>
      ) : null}

      {handle.error ? (
        <div className="page-db__notice" role="alert">
          {handle.error}
          <button type="button" className="page-db__link-btn" onClick={handle.clearError}>
            Dismiss
          </button>
        </div>
      ) : null}
      {queryProblem ? (
        <div className="page-db__notice" role="alert">
          {queryProblem}
        </div>
      ) : null}

      {selected.size > 0 && !readOnly ? (
        <BulkBar
          count={selected.size}
          properties={schema.properties}
          onClear={() => {
            setSelected(new Set())
          }}
          onDelete={() => {
            edit([{ op: 'bulkDelete', ids: [...selected] }])
            setSelected(new Set())
          }}
          onDuplicate={() => {
            const title = schema.properties.find((p) => p.type === 'title')
            const copies = result.rows
              .filter((r) => selected.has(r.id))
              .map((r) => ({
                op: 'addRow' as const,
                values: {
                  ...r.values,
                  ...(title ? { [title.id]: `${String(r.values[title.id] ?? 'Untitled')} copy` } : {}),
                },
              }))
            if (copies.length === 0) return
            edit(copies)
            setSelected(new Set())
          }}
          onSet={(property, value) => {
            edit([{ op: 'bulkUpdate', ids: [...selected], values: { [property.id]: value } }])
          }}
        />
      ) : null}

      {peek && peekRow && peek.mode === 'full' ? null : (
        <DatabaseHostProvider host={host}>
          <Body {...bodyProps} />
        </DatabaseHostProvider>
      )}
      {shownRows.length === 0 && view.layout !== 'table' ? emptyNode : null}
      <p className="page-db__count" aria-live="polite">
        {shownRows.length === rows.length
          ? `${String(rows.length)} rows`
          : `${String(shownRows.length)} of ${String(rows.length)} rows`}
      </p>

      {peek && peekRow ? (
        <DatabaseHostProvider host={host}>
          <RowPeek
            mode={peek.mode}
            row={peekRow}
            storedRow={storedById.get(peekRow.id) ?? peekRow}
            properties={schema.properties}
            locked={readOnly}
            body={host.renderRowPage?.(databaseId, peekRow.id)}
            titles={computed.titles}
            candidates={computed.candidates}
            errors={computed.errors}
            rich={computed.rich}
            rollupOriginals={computed.rollupOriginals}
            pageLayout={schema.pageLayout}
            linkDatabases={links?.databases ?? []}
            onCell={(property, value) => {
              if (computedIds.has(property.id) && property.type !== 'relation') return
              edit([{ op: 'updateRow', id: peekRow.id, values: { [property.id]: value } }])
            }}
            onIcon={(icon) => {
              edit([{ op: 'setRowIcon', id: peekRow.id, icon }])
            }}
            onCover={(cover) => {
              edit([{ op: 'setRowCover', id: peekRow.id, cover }])
            }}
            onRunButton={(property) => runButtonForRow(peekRow.id, property)}
            onCreateOption={(property: Property, options: readonly SelectOption[], value: unknown) => {
              if (property.type !== 'select' && property.type !== 'multi_select' && property.type !== 'status') return
              const added = options[options.length - 1]
              const config =
                property.type === 'status' && added
                  ? {
                      ...property.config,
                      options,
                      groups: property.config.groups.map((g, i) =>
                        i === 0 ? { ...g, optionIds: [...g.optionIds, added.id] } : g,
                      ),
                    }
                  : { ...property.config, options }
              edit([
                { op: 'setPropertyConfig', id: property.id, config },
                { op: 'updateRow', id: peekRow.id, values: { [property.id]: value } },
              ])
            }}
            onCreatePerson={(property: Property, people: readonly PersonValue[], value: readonly PersonValue[]) => {
              if (property.type !== 'person') return
              edit([
                { op: 'setPropertyConfig', id: property.id, config: { ...property.config, people } },
                { op: 'updateRow', id: peekRow.id, values: { [property.id]: value } },
              ])
            }}
            onOpenRelated={(relatedId) => {
              if (storedById.has(relatedId)) setPeek({ rowId: relatedId, mode: peek.mode })
              else host.openRowPage?.(databaseId, relatedId)
            }}
            onCreateRelated={createRelatedRow}
            onUpdatePageLayout={
              locked
                ? undefined
                : (pageLayout) => {
                    edit([{ op: 'updateDatabase', changes: { pageLayout } }])
                  }
            }
            hasPrev={peekIndex > 0}
            hasNext={peekIndex >= 0 && peekIndex < shownRows.length - 1}
            onPrev={() => {
              const prevRow = peekIndex > 0 ? shownRows[peekIndex - 1] : undefined
              if (prevRow) setPeek({ rowId: prevRow.id, mode: peek.mode })
            }}
            onNext={() => {
              const nextRow = peekIndex >= 0 && peekIndex < shownRows.length - 1 ? shownRows[peekIndex + 1] : undefined
              if (nextRow) setPeek({ rowId: nextRow.id, mode: peek.mode })
            }}
            onMode={(mode) => {
              setPeek({ rowId: peekRow.id, mode })
            }}
            onClose={() => {
              setPeek(null)
            }}
          />
        </DatabaseHostProvider>
      ) : null}
      {editingTemplate
        ? (() => {
            const template = schema.templates.find((t) => t.id === editingTemplate)
            if (!template) return null
            const synthetic = {
              id: template.id,
              databaseId,
              icon: template.icon ?? null,
              values: template.values as StoredRow['values'],
              revision: 0,
              seq: 0,
              createdAt: 0,
              updatedAt: 0,
            }
            return (
              <RowPeek
                mode="side"
                row={synthetic}
                properties={schema.properties}
                body={host.renderRowPage?.(databaseId, template.id)}
                onIcon={(icon) => {
                  edit([{ op: 'updateTemplate', id: template.id, changes: { icon } }])
                }}
                onCell={(property, value) => {
                  edit([
                    {
                      op: 'updateTemplate',
                      id: template.id,
                      changes: { values: { ...template.values, [property.id]: value } },
                    },
                  ])
                }}
                onMode={() => {}}
                onClose={() => {
                  setEditingTemplate(null)
                }}
              />
            )
          })()
        : null}
      {confirmPrompt ? (
        <div
          className="page-db__scrim page-db__confirm-scrim"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              confirmPrompt.resolve(false)
              setConfirmPrompt(null)
            }
          }}
        >
          <div
            className="page-db__confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirmation"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                confirmPrompt.resolve(false)
                setConfirmPrompt(null)
              }
            }}
          >
            <p className="page-db__confirm-msg">{confirmPrompt.message}</p>
            <div className="page-db__confirm-actions">
              <button
                type="button"
                className="page-db__btn"
                onClick={() => {
                  confirmPrompt.resolve(false)
                  setConfirmPrompt(null)
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="page-db__btn page-db__btn--primary"
                autoFocus
                onClick={() => {
                  confirmPrompt.resolve(true)
                  setConfirmPrompt(null)
                }}
              >
                {confirmPrompt.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function BulkBar({
  count,
  properties,
  onClear,
  onDelete,
  onDuplicate,
  onSet,
}: {
  readonly count: number
  readonly properties: readonly Property[]
  readonly onClear: () => void
  readonly onDelete: () => void
  readonly onDuplicate?: () => void
  readonly onSet: (property: Property, value: unknown) => void
}) {
  const editable = useMemo(
    () =>
      properties.filter(
        (p) =>
          p.type !== 'title' && p.type !== 'created_time' && p.type !== 'last_edited_time' && p.type !== 'unique_id',
      ),
    [properties],
  )
  const [id, setId] = useState(editable[0]?.id ?? '')
  const property = editable.find((p) => p.id === id)
  const blank: StoredRow = { id: '', databaseId: '', values: {}, revision: 0, seq: 0, createdAt: 0, updatedAt: 0 }
  return (
    <div className="page-db__bulk" role="region" aria-label="Selected rows">
      <span className="page-db__bulk-count">{count} selected</span>
      <span className="page-db__bulk-actions">
        {onDuplicate ? (
          <button type="button" className="page-db__btn" onClick={onDuplicate}>
            Duplicate
          </button>
        ) : null}
        <button type="button" className="page-db__btn" onClick={onDelete}>
          Delete
        </button>
        <button type="button" className="page-db__btn" onClick={onClear}>
          Clear
        </button>
      </span>
      {property ? (
        <>
          <Select
            aria-label="Property to set"
            value={id}
            onChange={(e) => {
              setId(e.currentTarget.value)
            }}
          >
            {editable.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <CellEditor key={id} property={property} row={blank} onCommit={(v) => onSet(property, v)} />
        </>
      ) : null}
    </div>
  )
}

// Dashboard widgets render nested databases through this slot (avoids an import cycle).
nestedDatabaseView.current = DatabaseView
