import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import type { DatabaseEditResult, DatabaseEngine, DatabaseStep } from '../engine'
import { resolveComputed, type ComputedResult } from '../computed'
import type { DatabaseStore } from '../store'
import type {
  DatabaseSchema,
  FilterNode,
  OpenPagesIn,
  PersonValue,
  Property,
  StoredDatabase,
  StoredRow,
  View,
} from '../types'
import type { JsonValue } from '../../editor/core/json'

/** What a map slot receives: the pins to draw and what to do when one is picked. */
export interface MapSlotProps {
  readonly pins: readonly {
    readonly id: string
    readonly name: string
    readonly title: string
    readonly lat: number
    readonly lng: number
  }[]
  readonly onOpen: (rowId: string) => void
}

/** What a timeline slot receives: rows, schema, view, resolved properties, and mutation callbacks. */
export interface TimelineSlotProps {
  readonly rows: readonly StoredRow[]
  readonly schema: DatabaseSchema
  readonly view: View
  readonly dateProperty: Property
  readonly endDateProperty?: Property
  readonly colorProperty?: Property
  readonly dependencyProperty?: Property
  readonly onOpen: (rowId: string) => void
  readonly onUpdateRow: (rowId: string, values: Readonly<Record<string, unknown>>) => void
  readonly onAddRow?: (values: Readonly<Record<string, unknown>>) => unknown
  readonly locked: boolean
}

/** What the host gives every database on the page: the engine, the store behind it, and how to show a row as a page. */
export interface DatabaseHost {
  readonly engine: DatabaseEngine
  readonly store: DatabaseStore
  /** Active actor identity for created_by / last_edited_by and feed/verification authoring. */
  readonly currentActor?: PersonValue
  /** Resolves a stored blobId into a safe display URL (for cover images & file previews). */
  readonly resolveBlobUrl?: (blobId: string) => string | Promise<string | null>
  /** Shows the page body of a row (the host's editor). Without it the peek shows properties only. */
  readonly renderRowPage?: (databaseId: string, rowId: string) => ReactNode
  /** Called to open a row as a full page. Without it, "full" opens inside the database block. */
  /** Finds places for a name or address (a geocoder the host chooses). Without it a place holds only what is typed. */
  readonly lookupPlace?: (
    query: string,
  ) => Promise<readonly { name: string; address?: string; lat?: number; lng?: number }[]>
  /** Optional tile map for the map view (see interfaceMapSlot). Without it the built-in SVG plot is drawn. */
  readonly renderMap?: (props: MapSlotProps) => ReactNode
  /** Optional Gantt renderer for the timeline view (see interfaceGanttSlot). Without it the built-in TimelineView is drawn. */
  readonly renderTimeline?: (props: TimelineSlotProps) => ReactNode
  readonly openRowPage?: (databaseId: string, rowId: string) => void
  /** Runs an external action from a button or automation (a webhook, an integration) under the host's rules. */
  readonly runExternalAction?: (
    name: string,
    payload: JsonValue | undefined,
    context: { readonly databaseId: string; readonly rowId?: string },
  ) => void | Promise<void>
  /** Copies a page body (a template's content) onto another page (a row just made from that template). */
  readonly copyPageContent?: (fromPageId: string, toPageId: string) => void | Promise<void>
  /**
   * Drops a row's page body. Called only by delete-forever, because it is the only path that removes a row for
   * good: trashing a row leaves the body alone, which is what makes a restore lossless.
   */
  readonly deleteRowPage?: (databaseId: string, rowId: string) => void | Promise<void>
}

const HostContext = createContext<DatabaseHost | null>(null)

export function DatabaseHostProvider({
  host,
  children,
}: {
  readonly host: DatabaseHost
  readonly children: ReactNode
}) {
  return <HostContext.Provider value={host}>{children}</HostContext.Provider>
}

let defaultHost: DatabaseHost | null = null
/** A host for every database on the page when no provider is above it (blocks may render outside the app's React tree). */
export function setDefaultDatabaseHost(host: DatabaseHost | null): void {
  defaultHost = host
}

/** Props a nested database (a dashboard widget or tabbed linked view) is rendered with. */
export interface NestedDatabaseProps {
  readonly databaseId: string
  readonly host?: DatabaseHost
  readonly initialViewId?: string
  readonly onViewChange?: (viewId: string | null) => void
  /** A dashboard tile draws the view's contents only; 'full' is the block as a page shows it. */
  readonly chrome?: 'full' | 'widget'
  /** The page is being read, not edited, so no editing affordance is drawn. */
  readonly readOnly?: boolean
  /** Additional filter ANDed onto the view (e.g. from a dashboard filter bar or linked row tab). */
  readonly externalFilter?: FilterNode | null
  /** Shared search text propagated from a parent dashboard. */
  readonly externalSearch?: string
}

/**
 * The DatabaseView component, registered by its own module. Dashboard widgets render through this slot so the
 * dashboard module never imports the view module (which would be an import cycle).
 */
export const nestedDatabaseView: { current: ComponentType<NestedDatabaseProps> | null } = { current: null }

export function useDatabaseHost(): DatabaseHost | null {
  return useContext(HostContext) ?? defaultHost
}

export type DatabaseState =
  | { readonly status: 'loading' }
  | { readonly status: 'missing' }
  | {
      readonly status: 'ready'
      readonly db: StoredDatabase
      /** Live rows only: a row in the trash is not part of any view, count or group. */
      readonly rows: readonly StoredRow[]
      /** Rows in the database's trash, newest first. Restore or delete them for good. */
      readonly trashedRows: readonly StoredRow[]
      readonly computed: ComputedResult
    }

export interface DatabaseHandle {
  readonly state: DatabaseState
  /** Applies a batch. Resolves to the engine result; the state refreshes on success. */
  edit(steps: readonly DatabaseStep[]): Promise<DatabaseEditResult>
  undo(): Promise<DatabaseEditResult>
  redo(): Promise<DatabaseEditResult>
  readonly canUndo: boolean
  readonly canRedo: boolean
  /** The last refused edit, for a small notice. */
  readonly error: string | null
  clearError(): void
}

/** Loads one database and its rows, keeps them current (store subscription plus a refresh after each own edit). */
export function useDatabase(host: DatabaseHost, databaseId: string): DatabaseHandle {
  const [state, setState] = useState<DatabaseState>({ status: 'loading' })
  const [error, setError] = useState<string | null>(null)
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false })
  const alive = useRef(true)
  const seq = useRef(0)

  const syncHistory = useCallback(() => {
    const canUndo = host.engine.canUndo(databaseId)
    const canRedo = host.engine.canRedo(databaseId)
    setHistoryState((prev) => (prev.canUndo === canUndo && prev.canRedo === canRedo ? prev : { canUndo, canRedo }))
  }, [host.engine, databaseId])

  const load = useCallback(async () => {
    const mine = ++seq.current
    const db = await host.store.getDatabase(databaseId)
    if (!db) {
      if (alive.current && mine === seq.current) setState({ status: 'missing' })
      return
    }
    const all = await host.store.listRows(databaseId)
    // One place decides what a view sees: a trashed row keeps its values and its page body but leaves every
    // view, count and group, and it is listed separately for the trash.
    const rows = all.filter((row) => row.trashedAt === undefined || row.trashedAt === null)
    const trashedRows = all
      .filter((row) => row.trashedAt !== undefined && row.trashedAt !== null)
      .sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0))
    const computed = await resolveComputed(host.store, databaseId, db.schema, rows, Date.now(), 0, host.currentActor)
    if (alive.current && mine === seq.current) {
      setState({ status: 'ready', db, rows, trashedRows, computed })
      syncHistory()
    }
  }, [host.store, host.currentActor, databaseId, syncHistory])

  useEffect(() => {
    alive.current = true
    void load()
    const unsubscribe = host.store.subscribe?.(() => {
      void load()
    })
    return () => {
      alive.current = false
      unsubscribe?.()
    }
  }, [host.store, databaseId, load])

  const finish = useCallback(
    async (result: DatabaseEditResult) => {
      if (result.ok) setError(null)
      else setError(result.errors[0]?.message ?? 'That change was not accepted.')
      syncHistory()
      await load()
      return result
    },
    [load, syncHistory],
  )

  const edit = useCallback(
    (steps: readonly DatabaseStep[]) =>
      host.engine.edit(databaseId, { steps, ...(host.currentActor ? { actor: host.currentActor } : {}) }).then(finish),
    [host.engine, host.currentActor, databaseId, finish],
  )
  const undo = useCallback(() => host.engine.undo(databaseId).then(finish), [host.engine, databaseId, finish])
  const redo = useCallback(() => host.engine.redo(databaseId).then(finish), [host.engine, databaseId, finish])
  const clearError = useCallback(() => {
    setError(null)
  }, [])

  return useMemo(
    () => ({
      state,
      edit,
      undo,
      redo,
      canUndo: historyState.canUndo,
      canRedo: historyState.canRedo,
      error,
      clearError,
    }),
    [state, edit, undo, redo, historyState.canUndo, historyState.canRedo, error, clearError],
  )
}

export const DEFAULT_OPEN: OpenPagesIn = 'side'
