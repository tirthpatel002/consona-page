import { matchesFilter, queryView, QueryError, validateFilter, type CalcResult, type RowGroup } from './query'
import { isSafeImageUrl, propertyType, parseActionSteps } from './properties'
import { runActionSteps, type ActionHooks } from './actions'
import { ensureReverse, relationConfig, removeReverse, selfReverse, syncRelations } from './relations'
import { resolveComputed } from './computed'
import {
  addProperty,
  convertValue,
  DatabaseSchemaError,
  defaultView,
  getProperty,
  makeProperty,
  newDatabaseSchema,
  newId,
  parseRowValues,
  removeProperty,
  renameProperty,
  reorderProperty,
  updatePropertyConfig,
  valueToText,
  validateSchema,
} from './schema'
import { DatabaseNotFoundError, StaleRecordError, type DatabaseStore } from './store'
import { LOCAL_AUTHOR } from './types'
import type {
  Automation,
  AutomationTrigger,
  DatabaseSchema,
  DatabaseTemplate,
  FilterNode,
  PageLayoutConfig,
  PersonValue,
  Property,
  PropertyConfigs,
  PropertyType,
  PropertyValue,
  RepeatInterval,
  RowWrite,
  StoredDatabase,
  StoredRow,
  View,
  ViewLayout,
} from './types'

/** One small change. A batch of steps is applied whole or not at all. */
export type DatabaseStep =
  | { readonly op: 'setTitle'; readonly title: string }
  | {
      readonly op: 'updateDatabase'
      readonly changes: {
        readonly title?: string
        readonly description?: string
        readonly icon?: string | null
        readonly showTitle?: boolean
        readonly pageLayout?: PageLayoutConfig | null
      }
    }
  | { readonly op: 'lock'; readonly locked: boolean }
  | {
      readonly op: 'addProperty'
      readonly name: string
      readonly type: PropertyType
      readonly config?: Record<string, unknown>
      readonly id?: string
    }
  | { readonly op: 'renameProperty'; readonly id: string; readonly name: string }
  | { readonly op: 'setPropertyConfig'; readonly id: string; readonly config: Record<string, unknown> }
  | {
      readonly op: 'changePropertyType'
      readonly id: string
      readonly type: PropertyType
      readonly config?: Record<string, unknown>
    }
  | { readonly op: 'removeProperty'; readonly id: string }
  | { readonly op: 'reorderProperty'; readonly id: string; readonly toIndex: number }
  | {
      readonly op: 'addRow'
      readonly id?: string
      readonly values?: Readonly<Record<string, unknown>>
      readonly templateId?: string
      readonly icon?: string | null
      readonly cover?: string | null
    }
  | { readonly op: 'updateRow'; readonly id: string; readonly values: Readonly<Record<string, unknown>> }
  /** Moves a row to the database's trash: its values and its page body stay, and it can be restored. */
  | { readonly op: 'deleteRow'; readonly id: string }
  /** Brings a trashed row back. */
  | { readonly op: 'restoreRow'; readonly id: string }
  /** Drops a trashed row for good. This is the only path that removes a row from storage. */
  | { readonly op: 'deleteRowForever'; readonly id: string }
  | { readonly op: 'setRowIcon'; readonly id: string; readonly icon: string | null }
  | { readonly op: 'setRowCover'; readonly id: string; readonly cover: string | null }
  | { readonly op: 'toggleReaction'; readonly id: string; readonly emoji: string; readonly actor?: string }
  /** Manual order: put row `id` immediately before row `before`, or last when `before` is null. */
  | { readonly op: 'moveRow'; readonly id: string; readonly before: string | null }
  /** Sets the same values on rows by id or by filter (all rows when neither is given). */
  | {
      readonly op: 'bulkUpdate'
      readonly ids?: readonly string[]
      readonly filter?: FilterNode
      readonly values: Readonly<Record<string, unknown>>
    }
  | { readonly op: 'bulkDelete'; readonly ids?: readonly string[]; readonly filter?: FilterNode }
  | { readonly op: 'addView'; readonly layout: ViewLayout; readonly name?: string; readonly id?: string }
  | { readonly op: 'updateView'; readonly id: string; readonly changes: Partial<Omit<View, 'id'>> }
  | { readonly op: 'duplicateView'; readonly id: string; readonly name?: string }
  | { readonly op: 'removeView'; readonly id: string }
  | { readonly op: 'reorderView'; readonly id: string; readonly toIndex: number }
  | {
      readonly op: 'addAutomation'
      readonly id?: string
      readonly name: string
      readonly trigger: AutomationTrigger
      readonly action: readonly unknown[]
      readonly enabled?: boolean
    }
  | {
      readonly op: 'updateAutomation'
      readonly id: string
      readonly changes: Partial<Omit<Automation, 'id'>>
    }
  | { readonly op: 'removeAutomation'; readonly id: string }
  | {
      readonly op: 'addTemplate'
      readonly id?: string
      readonly name: string
      readonly icon?: string | null
      readonly isDefault?: boolean
      readonly values?: Readonly<Record<string, unknown>>
      readonly repeat?: RepeatInterval | null
    }
  | {
      readonly op: 'updateTemplate'
      readonly id: string
      readonly changes: Partial<Omit<DatabaseTemplate, 'id'>>
    }
  | { readonly op: 'removeTemplate'; readonly id: string }

export type DatabaseEditErrorCode =
  | 'not_found'
  | 'locked'
  | 'stale'
  | 'invalid_step'
  | 'invalid_value'
  | 'unknown_row'
  | 'unknown_view'
  | 'duplicate_row'
  | 'last_view'
  | 'store_failed'
  | 'nothing_to_undo'
  | 'nothing_to_redo'
  | 'changed_since'
  | (string & {})

export interface DatabaseEditError {
  readonly code: DatabaseEditErrorCode
  readonly message: string
  readonly step?: number
}

export type DatabaseEditResult =
  | {
      readonly ok: true
      /** Revision of the database record after the batch. */
      readonly revision: number
      readonly rowsAdded: readonly string[]
      readonly rowsChanged: readonly string[]
      readonly rowsDeleted: readonly string[]
      readonly propertyIds: readonly string[]
      readonly viewIds: readonly string[]
      /** Properties touched per changed row (drives propertyEdited automations). */
      readonly editedProperties?: Readonly<Record<string, readonly string[]>>
      readonly replayed?: true
    }
  | { readonly ok: false; readonly errors: readonly DatabaseEditError[] }

export interface DatabaseEditRequest {
  readonly requestId?: string
  /** Revision from the last read. A batch that changes the schema or views is refused when the database moved on. */
  readonly baseRevision?: number
  /** Active actor stamping `createdBy` / `lastEditedBy` for this batch. */
  readonly actor?: PersonValue
  readonly steps: readonly DatabaseStep[]
}

export interface RowRead {
  readonly id: string
  /** Property name to readable text (select names, `2026-12-04`, `true`, `T-7`). Empty values are left out. */
  readonly values: Readonly<Record<string, string>>
}

export interface QueryRequest {
  readonly viewId?: string
  /** A view to use as given, instead of a saved one (for quick filters and agent queries). */
  readonly view?: Partial<Omit<View, 'id' | 'name'>>
  /** Extra filter ANDed with the view's own. */
  readonly filter?: FilterNode
  readonly offset?: number
  readonly limit?: number
  readonly now?: number
}

export interface QueryResponse {
  readonly revision: number
  readonly total: number
  readonly rows: readonly RowRead[]
  readonly groups:
    | readonly {
        readonly key: string
        readonly label: string
        readonly rowIds: readonly string[]
        readonly sub?: readonly { readonly key: string; readonly label: string; readonly rowIds: readonly string[] }[]
      }[]
    | null
  readonly calculations: Readonly<Record<string, CalcResult>>
  readonly truncated: boolean
  /** One line per row: `[id] Title | Property: value | ...`. */
  readonly compact: string
}

export interface DatabaseEngineOptions {
  readonly store: DatabaseStore
  readonly now?: () => number
  /** Default author identity for created_by / last_edited_by when not supplied per edit. */
  readonly actor?: PersonValue
}

export interface DatabaseEngine {
  readonly store: DatabaseStore
  createDatabase(options?: {
    readonly id?: string
    readonly title?: string
  }): Promise<{ readonly id: string; readonly schema: DatabaseSchema }>
  duplicateDatabase(
    id: string,
    options?: { readonly newId?: string; readonly title?: string; readonly withRows?: boolean },
  ): Promise<string>
  schema(id: string): Promise<StoredDatabase>
  edit(id: string, request: DatabaseEditRequest): Promise<DatabaseEditResult>
  query(id: string, request?: QueryRequest): Promise<QueryResponse>
  row(id: string, rowId: string): Promise<StoredRow | null>
  undo(id: string): Promise<DatabaseEditResult>
  redo(id: string): Promise<DatabaseEditResult>
  canUndo(id: string): boolean
  canRedo(id: string): boolean
  /** Runs an automation's action (the host's scheduler calls this for recurring triggers). */
  runAutomation(id: string, automationId: string, hooks?: ActionHooks): Promise<ActionRunResult>
  /** Runs a button property's action for one row. */
  runButton(id: string, rowId: string, propertyId: string, hooks?: ActionHooks): Promise<ActionRunResult>
  /**
   * Adds a row from a template and stamps the template's lastRunAt (the host's scheduler calls this for
   * repeating templates; the row's page body, if any, is copied by the host under the returned row id).
   */
  instantiateTemplate(
    id: string,
    templateId: string,
    actor?: PersonValue,
  ): Promise<{ readonly ok: boolean; readonly rowId?: string; readonly error?: string }>
}

export interface ActionRunResult {
  readonly ok: boolean
  readonly error?: string
}

const MAX_STEPS = 1000
const MAX_BULK_ROWS = 50_000
const LOG_LIMIT = 50

class Refusal extends Error {
  readonly error: DatabaseEditError
  constructor(code: DatabaseEditErrorCode, message: string, step?: number) {
    super(message)
    this.error = { code, message, ...(step === undefined ? {} : { step }) }
  }
}

interface UndoEntry {
  readonly schemaBefore: StoredDatabase | null
  readonly schemaAfter: StoredDatabase | null
  readonly schemaAfterRevision: number | null
  readonly rowsBefore: ReadonlyMap<string, StoredRow | null>
  readonly rowsAfter: ReadonlyMap<string, StoredRow | null>
  readonly rowsAfterRevision: ReadonlyMap<string, number | null>
}

function resolveTemplateTokens(
  schema: DatabaseSchema,
  values: Readonly<Record<string, unknown>>,
  nowMs: number,
): Record<string, unknown> {
  const isoFull = new Date(nowMs).toISOString().slice(0, 16)
  const isoDay = isoFull.slice(0, 10)
  const replaceInText = (text: string): string => text.replace(/@Today\b/gi, isoDay).replace(/@Now\b/gi, isoFull)
  const out: Record<string, unknown> = {}
  for (const [propId, raw] of Object.entries(values)) {
    const prop = getProperty(schema, propId)
    if (prop?.type === 'date') {
      if (typeof raw === 'string') {
        const lower = raw.trim().toLowerCase()
        if (lower === '@today') {
          out[propId] = { start: isoDay }
          continue
        }
        if (lower === '@now') {
          out[propId] = { start: isoFull }
          continue
        }
      }
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const rec = raw as Record<string, unknown>
        const next: Record<string, unknown> = { ...rec }
        if (typeof rec.start === 'string') {
          const lower = rec.start.trim().toLowerCase()
          if (lower === '@today') next.start = isoDay
          else if (lower === '@now') next.start = isoFull
        }
        if (typeof rec.end === 'string') {
          const lower = rec.end.trim().toLowerCase()
          if (lower === '@today') next.end = isoDay
          else if (lower === '@now') next.end = isoFull
        }
        out[propId] = next
        continue
      }
    }
    if (typeof raw === 'string' && /@(?:today|now)\b/i.test(raw)) {
      out[propId] = replaceInText(raw)
      continue
    }
    out[propId] = raw
  }
  return out
}

const isDynamicDateToken = (v: unknown): boolean => typeof v === 'string' && /^@(?:today|now)$/i.test(v.trim())

/**
 * Validates template values like `parseRowValues`, while permitting dynamic `@Today` / `@Now` tokens
 * in `date` properties (resolved at instantiation time by `resolveTemplateTokens`).
 */
function parseTemplateValues(
  schema: DatabaseSchema,
  values: Readonly<Record<string, unknown>>,
): Record<string, PropertyValue> {
  const dynamicDates: Record<string, PropertyValue> = {}
  const regular: Record<string, unknown> = {}
  for (const [propId, raw] of Object.entries(values)) {
    const prop = getProperty(schema, propId)
    if (prop?.type === 'date') {
      if (isDynamicDateToken(raw)) {
        dynamicDates[propId] = { start: (raw as string).trim() }
        continue
      }
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const rec = raw as Record<string, unknown>
        if (isDynamicDateToken(rec.start) || isDynamicDateToken(rec.end)) {
          const start = typeof rec.start === 'string' ? rec.start.trim() : ''
          const end = typeof rec.end === 'string' ? rec.end.trim() : undefined
          if (start) {
            dynamicDates[propId] = end ? { start, end } : { start }
            continue
          }
        }
      }
    }
    regular[propId] = raw
  }
  return { ...parseRowValues(schema, regular), ...dynamicDates }
}

export function createDatabaseEngine(options: DatabaseEngineOptions): DatabaseEngine {
  const { store } = options
  const clock = options.now ?? Date.now
  const defaultActor: PersonValue = options.actor ?? { id: 'local-author', name: LOCAL_AUTHOR }
  const undoStacks = new Map<string, UndoEntry[]>()
  const redoStacks = new Map<string, UndoEntry[]>()
  const requestLogs = new Map<string, Map<string, DatabaseEditResult>>()
  // One batch at a time per database: batches read, compute and write, so they must not interleave.
  const queues = new Map<string, Promise<unknown>>()
  const serial = <T>(id: string, work: () => Promise<T>): Promise<T> => {
    const run = (queues.get(id) ?? Promise.resolve()).then(work, work)
    queues.set(
      id,
      run.catch(() => undefined),
    )
    return run
  }

  const load = async (id: string): Promise<StoredDatabase> => {
    const found = await store.getDatabase(id)
    if (!found) throw new Refusal('not_found', `No database "${id}".`)
    return found
  }

  const fromThrow = (error: unknown, step?: number): DatabaseEditError => {
    if (error instanceof Refusal) return error.error
    if (error instanceof DatabaseSchemaError)
      return { code: error.code, message: error.message, ...(step === undefined ? {} : { step }) }
    if (error instanceof QueryError)
      return { code: error.code, message: error.message, ...(step === undefined ? {} : { step }) }
    if (error instanceof StaleRecordError) return { code: 'stale', message: error.message }
    if (error instanceof DatabaseNotFoundError) return { code: 'not_found', message: error.message }
    return { code: 'store_failed', message: error instanceof Error ? error.message : String(error) }
  }

  async function applyBatch(id: string, request: DatabaseEditRequest, isUndo = false): Promise<DatabaseEditResult> {
    const log = requestLogs.get(id) ?? new Map<string, DatabaseEditResult>()
    if (request.requestId !== undefined && !isUndo) {
      const earlier = log.get(request.requestId)
      if (earlier) return earlier.ok ? { ...earlier, replayed: true } : earlier
    }
    let step = 0
    try {
      if (!Array.isArray(request.steps) || request.steps.length === 0 || request.steps.length > MAX_STEPS)
        throw new Refusal('invalid_step', `A batch has 1 to ${String(MAX_STEPS)} steps.`)
      const base = await load(id)
      const rowsList = await store.listRows(id)
      let schema = base.schema
      const rows = new Map<string, StoredRow>(rowsList.map((r) => [r.id, r]))
      // Working values only; stored rows are replaced at the end.
      const work = new Map<string, Record<string, PropertyValue> | null>()
      // A row's icon is not a property value, so it travels beside the values rather than inside them.
      const icons = new Map<string, string | null>()
      const covers = new Map<string, string | null>()
      const reactionsMap = new Map<string, Record<string, readonly string[]>>()
      const activeActor: PersonValue = request.actor ?? defaultActor
      // Manual order changes, applied on top of the stored ranks when the batch commits.
      const ranks = new Map<string, number>()
      const added: string[] = []
      const addedRelations: Property[] = []
      const removedRelations: Property[] = []
      const touchedSchema = { value: false }
      const propertyIds = new Set<string>()
      const viewIds = new Set<string>()
      const editedProps = new Map<string, Set<string>>()
      const noteEdit = (rowId: string, props: readonly string[]) => {
        const set = editedProps.get(rowId) ?? new Set<string>()
        for (const p of props) set.add(p)
        editedProps.set(rowId, set)
      }
      const currentValues = (rowId: string): Record<string, PropertyValue> | null => {
        if (work.has(rowId)) return work.get(rowId) ?? null
        const stored = rows.get(rowId)
        return stored ? { ...stored.values } : null
      }
      const liveIds = (): string[] =>
        [...new Set([...rows.keys(), ...work.keys()])].filter((rid) => currentValues(rid) !== null && !isTrashed(rid))
      const asRow = (rowId: string): StoredRow => {
        const stored = rows.get(rowId)
        const values = currentValues(rowId) ?? {}
        return stored
          ? { ...stored, values }
          : {
              id: rowId,
              databaseId: id,
              values,
              revision: 0,
              seq: Number.MAX_SAFE_INTEGER,
              createdAt: clock(),
              updatedAt: clock(),
            }
      }
      const schemaEditsLocked = () => {
        if (base.schema.locked) throw new Refusal('locked', 'This database is locked: only rows can change.', step)
      }
      const targets = (ids: readonly string[] | undefined, filter: FilterNode | undefined): string[] => {
        if (ids) {
          for (const rid of ids)
            if (currentValues(rid) === null) throw new Refusal('unknown_row', `No row "${rid}".`, step)
          return [...new Set(ids)]
        }
        if (filter) validateFilter(schema, filter)
        const now = clock()
        const hits = liveIds().filter((rid) => matchesFilter(schema, filter ?? null, asRow(rid), { now }))
        if (hits.length > MAX_BULK_ROWS)
          throw new Refusal('too_large', 'That would change too many rows at once.', step)
        return hits
      }
      const touch = (rowId: string, next: Record<string, PropertyValue> | null) => work.set(rowId, next)
      /** Trash state changes, applied at commit: a timestamp trashes, null restores, absence leaves it alone. */
      const trash = new Map<string, number | null>()
      /** A row is live unless it carries a trash time, whether stored or changed in this batch. */
      const isTrashed = (rowId: string): boolean => {
        if (trash.has(rowId)) return trash.get(rowId) !== null
        const storedAt = rows.get(rowId)?.trashedAt
        return storedAt !== undefined && storedAt !== null
      }
      const setView = (viewId: string, change: (v: View) => View) => {
        const index = schema.views.findIndex((v) => v.id === viewId)
        if (index < 0) throw new Refusal('unknown_view', `No view "${viewId}".`, step)
        const next = schema.views.map((v, i) => (i === index ? change(v) : v))
        schema = validateSchema({ ...schema, views: next })
        viewIds.add(viewId)
        touchedSchema.value = true
      }

      for (const [index, s] of request.steps.entries()) {
        step = index
        switch (s.op) {
          case 'setTitle':
            schemaEditsLocked()
            if (typeof s.title !== 'string') throw new Refusal('invalid_step', 'A title is text.', index)
            schema = validateSchema({ ...schema, title: s.title })
            touchedSchema.value = true
            break
          case 'updateDatabase': {
            schemaEditsLocked()
            const next: Record<string, unknown> = { ...schema }
            if (s.changes.title !== undefined) next.title = s.changes.title
            if (s.changes.description !== undefined) {
              if (s.changes.description === '') delete next.description
              else next.description = s.changes.description
            }
            if (s.changes.icon !== undefined) {
              if (s.changes.icon === null || s.changes.icon === '') delete next.icon
              else next.icon = s.changes.icon
            }
            if (s.changes.showTitle !== undefined) next.showTitle = s.changes.showTitle
            if (s.changes.pageLayout !== undefined) {
              if (s.changes.pageLayout === null) delete next.pageLayout
              else next.pageLayout = s.changes.pageLayout
            }
            schema = validateSchema(next as unknown as DatabaseSchema)
            touchedSchema.value = true
            break
          }
          case 'lock':
            schema = { ...schema, locked: s.locked === true }
            touchedSchema.value = true
            break
          case 'addProperty': {
            schemaEditsLocked()
            const property = makeProperty(s.name, s.type, s.config as never, s.id)
            schema = addProperty(schema, property)
            addedRelations.push(property)
            const partner = selfReverse(id, schema, property)
            if (partner) {
              schema = addProperty(schema, partner)
              propertyIds.add(partner.id)
            }
            propertyIds.add(property.id)
            touchedSchema.value = true
            if (property.type === 'unique_id') {
              // Number the rows that exist already, oldest first.
              for (const rid of liveIds().sort(
                (a, b) => (rows.get(a)?.seq ?? Infinity) - (rows.get(b)?.seq ?? Infinity),
              )) {
                const n = await store.allocateUniqueId(id, property.id)
                touch(rid, { ...(currentValues(rid) ?? {}), [property.id]: n })
              }
            }
            break
          }
          case 'renameProperty':
            schemaEditsLocked()
            schema = renameProperty(schema, s.id, s.name)
            propertyIds.add(s.id)
            touchedSchema.value = true
            break
          case 'setPropertyConfig': {
            schemaEditsLocked()
            const before = getProperty(schema, s.id)
            schema = updatePropertyConfig(schema, s.id, s.config)
            const after = getProperty(schema, s.id)
            propertyIds.add(s.id)
            touchedSchema.value = true
            // Rows must still satisfy the new settings (a removed select option clears that value).
            if (before && after) {
              for (const rid of liveIds()) {
                const values = currentValues(rid) ?? {}
                if (values[s.id] === undefined) continue
                const def = propertyType(after.type) as unknown as {
                  parseValue(raw: unknown, c: unknown): { ok: boolean }
                }
                if (!def.parseValue(values[s.id], after.config).ok) {
                  const { [s.id]: _gone, ...rest } = values
                  touch(rid, rest)
                } else if (after.type === 'multi_select') {
                  const known = new Set(
                    (after.config as { options: readonly { id: string }[] }).options.map((o) => o.id),
                  )
                  const kept = (values[s.id] as readonly string[]).filter((o) => known.has(o))
                  if (kept.length !== (values[s.id] as readonly string[]).length) {
                    const { [s.id]: _g, ...rest } = values
                    touch(rid, kept.length ? { ...rest, [s.id]: kept } : rest)
                  }
                }
              }
            }
            break
          }
          case 'changePropertyType': {
            schemaEditsLocked()
            const before = getProperty(schema, s.id)
            if (!before) throw new Refusal('unknown_property', `No property "${s.id}".`, index)
            if (before.type === 'title' || s.type === 'title')
              throw new Refusal('title_required', 'The title property keeps its type.', index)
            const replacement = makeProperty(before.name, s.type, s.config as never, before.id)
            schema = validateSchema({
              ...schema,
              properties: schema.properties.map((p) => (p.id === s.id ? replacement : p)),
            })
            propertyIds.add(s.id)
            touchedSchema.value = true
            for (const rid of liveIds()) {
              const values = currentValues(rid) ?? {}
              const converted = convertValue(before, replacement, values[s.id])
              const { [s.id]: _old, ...rest } = values
              touch(rid, converted === undefined ? rest : { ...rest, [s.id]: converted })
            }
            if (replacement.type === 'unique_id') {
              for (const rid of liveIds().sort(
                (a, b) => (rows.get(a)?.seq ?? Infinity) - (rows.get(b)?.seq ?? Infinity),
              )) {
                const n = await store.allocateUniqueId(id, replacement.id)
                touch(rid, { ...(currentValues(rid) ?? {}), [replacement.id]: n })
              }
            }
            break
          }
          case 'removeProperty': {
            schemaEditsLocked()
            const gone = getProperty(schema, s.id)
            if (gone?.type === 'relation') {
              removedRelations.push(gone)
              const c = relationConfig(gone)
              if (c.reverseId !== null && c.targetDatabaseId === id && getProperty(schema, c.reverseId)) {
                schema = removeProperty(schema, c.reverseId)
                propertyIds.add(c.reverseId)
                for (const rid of liveIds()) {
                  const values = currentValues(rid) ?? {}
                  if (values[c.reverseId] !== undefined)
                    touch(rid, Object.fromEntries(Object.entries(values).filter(([k]) => k !== c.reverseId)))
                }
              }
            }
            schema = removeProperty(schema, s.id)
            propertyIds.add(s.id)
            touchedSchema.value = true
            for (const rid of liveIds()) {
              const values = currentValues(rid) ?? {}
              if (values[s.id] !== undefined) {
                const { [s.id]: _x, ...rest } = values
                touch(rid, rest)
              }
            }
            break
          }
          case 'reorderProperty':
            schemaEditsLocked()
            schema = reorderProperty(schema, s.id, s.toIndex)
            propertyIds.add(s.id)
            touchedSchema.value = true
            break
          case 'addRow': {
            const rid = s.id ?? newId('r')
            if (currentValues(rid) !== null) throw new Refusal('duplicate_row', `Row "${rid}" already exists.`, index)
            const template = s.templateId ? schema.templates.find((t) => t.id === s.templateId) : undefined
            if (s.templateId && !template) throw new Refusal('invalid_step', `No template "${s.templateId}".`, index)
            const templateResolved = template ? resolveTemplateTokens(schema, template.values, clock()) : {}
            const parsed = parseRowValues(schema, { ...templateResolved, ...(s.values ?? {}) })
            for (const property of schema.properties) {
              if (property.type === 'unique_id')
                parsed[property.id] = (await store.allocateUniqueId(id, property.id)) as PropertyValue
            }
            touch(rid, parsed)
            if (s.icon !== undefined) icons.set(rid, s.icon)
            else if (template?.icon) icons.set(rid, template.icon)
            if (s.cover !== undefined) {
              if (s.cover !== null && !isSafeImageUrl(s.cover))
                throw new Refusal('invalid_step', 'Cover must be a safe http(s) or raster image URL.', index)
              covers.set(rid, s.cover)
            }
            added.push(rid)
            break
          }
          case 'updateRow': {
            const current = currentValues(s.id)
            if (current === null) throw new Refusal('unknown_row', `No row "${s.id}".`, index)
            touch(s.id, applyValues(schema, current, s.values))
            noteEdit(s.id, Object.keys(s.values))
            break
          }
          case 'setRowIcon': {
            if (currentValues(s.id) === null) throw new Refusal('unknown_row', `No row "${s.id}".`, index)
            if (s.icon !== null && (typeof s.icon !== 'string' || s.icon.length > 16))
              throw new Refusal('invalid_step', 'An icon is a short string or null.', index)
            icons.set(s.id, s.icon)
            break
          }
          case 'setRowCover': {
            if (currentValues(s.id) === null) throw new Refusal('unknown_row', `No row "${s.id}".`, index)
            if (s.cover !== null && (typeof s.cover !== 'string' || !isSafeImageUrl(s.cover)))
              throw new Refusal('invalid_step', 'A cover must be an http(s) or raster image URL, or null.', index)
            covers.set(s.id, s.cover)
            break
          }
          case 'toggleReaction': {
            if (currentValues(s.id) === null) throw new Refusal('unknown_row', `No row "${s.id}".`, index)
            const emoji = s.emoji.trim()
            if (!emoji || emoji.length > 16) throw new Refusal('invalid_step', 'Invalid reaction emoji.', index)
            const who = s.actor?.trim() || activeActor.id
            const existing = reactionsMap.get(s.id) ?? { ...(rows.get(s.id)?.reactions ?? {}) }
            const currentList = [...(existing[emoji] ?? [])]
            const nextList = currentList.includes(who) ? currentList.filter((x) => x !== who) : [...currentList, who]
            const nextReactions: Record<string, readonly string[]> = Object.fromEntries(
              Object.entries(existing).filter(([k]) => k !== emoji),
            )
            if (nextList.length > 0) nextReactions[emoji] = nextList
            reactionsMap.set(s.id, nextReactions)
            break
          }
          case 'deleteRow': {
            if (currentValues(s.id) === null) throw new Refusal('unknown_row', `No row "${s.id}".`, index)
            if (isTrashed(s.id)) break
            // Soft: the values and the page body stay, so a restore loses nothing.
            trash.set(s.id, clock())
            noteEdit(s.id, Object.keys(currentValues(s.id) ?? {}))
            break
          }
          case 'restoreRow': {
            if (currentValues(s.id) === null) throw new Refusal('unknown_row', `No row "${s.id}".`, index)
            if (!isTrashed(s.id)) break
            trash.set(s.id, null)
            noteEdit(s.id, Object.keys(currentValues(s.id) ?? {}))
            break
          }
          case 'deleteRowForever': {
            if (currentValues(s.id) === null) throw new Refusal('unknown_row', `No row "${s.id}".`, index)
            if (!isTrashed(s.id)) throw new Refusal('not_trashed', 'Only a trashed row can be deleted for good.', index)
            touch(s.id, null)
            break
          }
          case 'moveRow': {
            if (currentValues(s.id) === null) throw new Refusal('unknown_row', `No row "${s.id}".`, index)
            if (s.before !== null && currentValues(s.before) === null)
              throw new Refusal('unknown_row', `No row "${s.before}".`, index)
            if (s.before === s.id) throw new Refusal('invalid_step', 'A row cannot move before itself.', index)
            const rankOf = (rid: string): number =>
              ranks.get(rid) ?? rows.get(rid)?.rank ?? rows.get(rid)?.seq ?? Number.MAX_SAFE_INTEGER
            // A source either has a manual order or it does not. The first move gives every row the rank it
            // already had by creation order, so no source is ever half ranked.
            if (liveIds().some((rid) => rows.get(rid)?.rank === undefined))
              for (const rid of liveIds()) ranks.set(rid, rankOf(rid))
            const rest = liveIds()
              .filter((rid) => rid !== s.id)
              .sort((a, b) => rankOf(a) - rankOf(b))
            const at = s.before === null ? rest.length : rest.indexOf(s.before)
            const prev = at > 0 ? rest[at - 1] : undefined
            const next = rest[at]
            const between =
              prev === undefined && next === undefined
                ? 0
                : prev === undefined
                  ? rankOf(next ?? '') - 1
                  : next === undefined
                    ? rankOf(prev) + 1
                    : (rankOf(prev) + rankOf(next)) / 2
            if (prev !== undefined && next !== undefined && between <= rankOf(prev)) {
              // No gap left between the neighbours: renumber the data source in whole steps.
              rest.forEach((rid, i) => ranks.set(rid, (i + 1) * 1024))
              ranks.set(s.id, at * 1024 + 512)
            } else ranks.set(s.id, between)
            break
          }
          case 'bulkUpdate':
            for (const rid of targets(s.ids, s.filter)) {
              touch(rid, applyValues(schema, currentValues(rid) ?? {}, s.values))
              noteEdit(rid, Object.keys(s.values))
            }
            break
          case 'bulkDelete':
            for (const rid of targets(s.ids, s.filter)) touch(rid, null)
            break
          case 'addView': {
            schemaEditsLocked()
            const view = { ...defaultView(s.layout, s.name), ...(s.id ? { id: s.id } : {}) }
            schema = validateSchema({ ...schema, views: [...schema.views, view] })
            viewIds.add(view.id)
            touchedSchema.value = true
            break
          }
          case 'updateView':
            schemaEditsLocked()
            if (s.changes.filter) validateFilter(schema, s.changes.filter)
            setView(s.id, (v) => ({ ...v, ...s.changes, id: v.id }))
            break
          case 'duplicateView': {
            schemaEditsLocked()
            const source = schema.views.find((v) => v.id === s.id)
            if (!source) throw new Refusal('unknown_view', `No view "${s.id}".`, index)
            const copy = { ...source, id: newId('v'), name: s.name ?? `${source.name} copy` }
            schema = validateSchema({ ...schema, views: [...schema.views, copy] })
            viewIds.add(copy.id)
            touchedSchema.value = true
            break
          }
          case 'removeView':
            schemaEditsLocked()
            if (schema.views.length <= 1) throw new Refusal('last_view', 'A database keeps at least one view.', index)
            if (!schema.views.some((v) => v.id === s.id)) throw new Refusal('unknown_view', `No view "${s.id}".`, index)
            schema = { ...schema, views: schema.views.filter((v) => v.id !== s.id) }
            viewIds.add(s.id)
            touchedSchema.value = true
            break
          case 'reorderView': {
            schemaEditsLocked()
            const from = schema.views.findIndex((v) => v.id === s.id)
            if (from < 0) throw new Refusal('unknown_view', `No view "${s.id}".`, index)
            const list = [...schema.views]
            const [moved] = list.splice(from, 1)
            if (moved) list.splice(Math.max(0, Math.min(list.length, s.toIndex)), 0, moved)
            schema = { ...schema, views: list }
            viewIds.add(s.id)
            touchedSchema.value = true
            break
          }
          case 'addAutomation': {
            schemaEditsLocked()
            const automation: Automation = {
              id: s.id ?? newId('au'),
              name: s.name,
              trigger: s.trigger,
              action: parseActionSteps(s.action),
              enabled: s.enabled !== false,
            }
            schema = validateSchema({ ...schema, automations: [...schema.automations, automation] })
            touchedSchema.value = true
            break
          }
          case 'updateAutomation': {
            schemaEditsLocked()
            if (!schema.automations.some((a) => a.id === s.id))
              throw new Refusal('invalid_step', `No automation "${s.id}".`, index)
            schema = validateSchema({
              ...schema,
              automations: schema.automations.map((a) =>
                a.id === s.id
                  ? {
                      ...a,
                      ...s.changes,
                      ...(s.changes.action ? { action: parseActionSteps(s.changes.action) } : {}),
                    }
                  : a,
              ),
            })
            touchedSchema.value = true
            break
          }
          case 'removeAutomation': {
            schemaEditsLocked()
            schema = validateSchema({
              ...schema,
              automations: schema.automations.filter((a) => a.id !== s.id),
            })
            touchedSchema.value = true
            break
          }
          case 'addTemplate': {
            schemaEditsLocked()
            const template: DatabaseTemplate = {
              id: s.id ?? newId('tpl'),
              name: s.name,
              ...(s.icon !== undefined ? { icon: s.icon } : {}),
              ...(s.isDefault === true ? { isDefault: true } : {}),
              values: parseTemplateValues(schema, s.values ?? {}),
              repeat: s.repeat ?? null,
            }
            const existing = s.isDefault
              ? schema.templates.map((t) => (t.isDefault ? { ...t, isDefault: false } : t))
              : schema.templates
            schema = validateSchema({ ...schema, templates: [...existing, template] })
            touchedSchema.value = true
            break
          }
          case 'updateTemplate': {
            schemaEditsLocked()
            if (!schema.templates.some((t) => t.id === s.id))
              throw new Refusal('invalid_step', `No template "${s.id}".`, index)
            const settingDefault = s.changes.isDefault === true
            schema = validateSchema({
              ...schema,
              templates: schema.templates.map((t) =>
                t.id === s.id
                  ? {
                      ...t,
                      ...s.changes,
                      ...(s.changes.values ? { values: parseTemplateValues(schema, s.changes.values) } : {}),
                    }
                  : settingDefault && t.isDefault
                    ? { ...t, isDefault: false }
                    : t,
              ),
            })
            touchedSchema.value = true
            break
          }
          case 'removeTemplate': {
            schemaEditsLocked()
            schema = validateSchema({ ...schema, templates: schema.templates.filter((t) => t.id !== s.id) })
            touchedSchema.value = true
            break
          }
          default:
            throw new Refusal('invalid_step', `Unknown step "${String((s as { op?: unknown }).op)}".`, index)
        }
      }

      if (touchedSchema.value && request.baseRevision !== undefined && request.baseRevision !== base.revision)
        throw new Refusal('stale', `The database changed (revision ${String(base.revision)}); read it again.`)

      // ---- commit: compute writes, then write, rolling back on a failure part way.
      const writes: RowWrite[] = []
      const deletes: string[] = []
      const rowsBefore = new Map<string, StoredRow | null>()
      for (const rid of new Set([
        ...work.keys(),
        ...icons.keys(),
        ...covers.keys(),
        ...reactionsMap.keys(),
        ...trash.keys(),
      ])) {
        // A row can change only its icon, cover or reactions, so values come from the stored row when work has none for it.
        const values = work.has(rid) ? (work.get(rid) ?? null) : currentValues(rid)
        const stored = rows.get(rid)
        if (values === null) {
          if (stored) {
            deletes.push(rid)
            rowsBefore.set(rid, stored)
          }
          continue
        }
        const iconChange = icons.has(rid) ? icons.get(rid) !== (stored?.icon ?? null) : false
        const coverChange = covers.has(rid) ? covers.get(rid) !== (stored?.cover ?? null) : false
        const reactionChange = reactionsMap.has(rid)
        const trashChange = trash.has(rid) ? (trash.get(rid) ?? null) !== (stored?.trashedAt ?? null) : false
        if (
          stored &&
          sameValues(stored.values, values) &&
          !iconChange &&
          !coverChange &&
          !reactionChange &&
          !trashChange
        )
          continue
        rowsBefore.set(rid, stored ?? null)
        const isNew = !stored
        writes.push({
          id: rid,
          values,
          expectedRevision: stored ? stored.revision : null,
          ...(isNew ? { createdBy: activeActor, lastEditedBy: activeActor } : { lastEditedBy: activeActor }),
          ...(ranks.has(rid) ? { rank: ranks.get(rid) } : {}),
          ...(icons.has(rid) ? { icon: icons.get(rid) ?? null } : {}),
          ...(covers.has(rid) ? { cover: covers.get(rid) ?? null } : {}),
          ...(reactionsMap.has(rid) ? { reactions: reactionsMap.get(rid) } : {}),
          ...(trash.has(rid) ? { trashedAt: trash.get(rid) ?? null } : {}),
        })
      }
      // Rows that only moved keep their values and take the new rank.
      for (const [rid, rank] of ranks) {
        if (writes.some((w) => w.id === rid) || deletes.includes(rid)) continue
        const stored = rows.get(rid)
        if (!stored) continue
        rowsBefore.set(rid, stored)
        writes.push({
          id: rid,
          values: stored.values,
          expectedRevision: stored.revision,
          rank,
          trashedAt: stored.trashedAt ?? null,
        })
      }
      let revision = base.revision
      let afterSchema: StoredDatabase | null = null
      let written: readonly StoredRow[] = []
      try {
        if (touchedSchema.value) {
          afterSchema = await store.putDatabase(id, schema, { expectedRevision: base.revision })
          revision = afterSchema.revision
        }
        if (writes.length) written = await store.putRows(id, writes)
        if (deletes.length) await store.removeRows(id, deletes)
      } catch (error) {
        await rollback(id, base, afterSchema, writes, written, deletes, rowsBefore)
        throw error
      }
      try {
        for (const p of addedRelations) await ensureReverse(store, id, schema.title, p)
        for (const p of removedRelations) {
          if (relationConfig(p).targetDatabaseId !== id) await removeReverse(store, p)
        }
        const changes = [
          ...writes.map((w) => ({ id: w.id, before: rowsBefore.get(w.id) ?? null, after: w.values })),
          ...deletes.map((rid) => ({ id: rid, before: rowsBefore.get(rid) ?? null, after: null })),
        ]
        await syncRelations(store, id, schema, changes)
      } catch {
        // The partner side is repaired by the next edit; the batch itself has been applied.
      }
      const rowsAfterRevision = new Map<string, number | null>()
      const rowsAfter = new Map<string, StoredRow | null>()
      for (const row of written) {
        rowsAfterRevision.set(row.id, row.revision)
        rowsAfter.set(row.id, row)
      }
      for (const rid of deletes) {
        rowsAfterRevision.set(rid, null)
        rowsAfter.set(rid, null)
      }
      const result: DatabaseEditResult = {
        ok: true,
        revision,
        rowsAdded: added.filter((rid) => written.some((w) => w.id === rid)),
        rowsChanged: written.filter((w) => !added.includes(w.id)).map((w) => w.id),
        rowsDeleted: deletes,
        propertyIds: [...propertyIds],
        viewIds: [...viewIds],
        ...(editedProps.size > 0
          ? { editedProperties: Object.fromEntries([...editedProps].map(([k, v]) => [k, [...v]])) }
          : {}),
      }
      if (!isUndo) {
        const stack = undoStacks.get(id) ?? []
        stack.push({
          schemaBefore: afterSchema ? base : null,
          schemaAfter: afterSchema,
          schemaAfterRevision: afterSchema ? afterSchema.revision : null,
          rowsBefore,
          rowsAfter,
          rowsAfterRevision,
        })
        if (stack.length > LOG_LIMIT) stack.shift()
        undoStacks.set(id, stack)
        redoStacks.delete(id)
        if (request.requestId !== undefined) {
          log.set(request.requestId, result)
          if (log.size > LOG_LIMIT) log.delete(log.keys().next().value as string)
          requestLogs.set(id, log)
        }
      }
      return result
    } catch (error) {
      return { ok: false, errors: [fromThrow(error, error instanceof Refusal ? undefined : step)] }
    }
  }

  async function rollback(
    id: string,
    base: StoredDatabase,
    afterSchema: StoredDatabase | null,
    writes: readonly RowWrite[],
    written: readonly StoredRow[],
    deletes: readonly string[],
    before: ReadonlyMap<string, StoredRow | null>,
  ): Promise<void> {
    try {
      if (written.length) {
        const restore = written.flatMap((w) => {
          const prev = before.get(w.id)
          return prev
            ? [
                {
                  id: w.id,
                  values: prev.values,
                  rank: prev.rank ?? null,
                  icon: prev.icon ?? null,
                  trashedAt: prev.trashedAt ?? null,
                },
              ]
            : []
        })
        const created = written.filter((w) => !before.get(w.id)).map((w) => w.id)
        if (restore.length) await store.putRows(id, restore)
        if (created.length) await store.removeRows(id, created)
      } else void writes
      if (deletes.length) {
        const back = deletes.flatMap((rid) => {
          const row = before.get(rid)
          return row
            ? [
                {
                  id: rid,
                  values: row.values,
                  rank: row.rank ?? null,
                  icon: row.icon ?? null,
                  trashedAt: row.trashedAt ?? null,
                },
              ]
            : []
        })
        if (back.length) await store.putRows(id, back)
      }
      if (afterSchema) await store.putDatabase(id, base.schema)
    } catch {
      // Best effort: the store refused the first write too, which usually means nothing was applied.
    }
  }

  function applyValues(
    schema: DatabaseSchema,
    current: Record<string, PropertyValue>,
    values: Readonly<Record<string, unknown>>,
  ) {
    const parsed = parseRowValues(schema, values)
    const touched = new Set(Object.keys(values))
    const next = Object.fromEntries(Object.entries(current).filter(([key]) => !touched.has(key)))
    return { ...next, ...parsed }
  }

  const sameValues = (a: Readonly<Record<string, PropertyValue>>, b: Readonly<Record<string, PropertyValue>>) =>
    JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b))
  const sortKeys = (o: Readonly<Record<string, unknown>>) =>
    Object.fromEntries(Object.entries(o).sort(([x], [y]) => x.localeCompare(y)))

  const readRow = (schema: DatabaseSchema, row: StoredRow): RowRead => {
    const values: Record<string, string> = {}
    for (const property of schema.properties) {
      const text =
        property.type === 'created_time' || property.type === 'last_edited_time'
          ? new Date(property.type === 'created_time' ? row.createdAt : row.updatedAt).toISOString()
          : property.type === 'created_by'
            ? (row.createdBy?.name ?? defaultActor.name)
            : property.type === 'last_edited_by'
              ? (row.lastEditedBy?.name ?? row.createdBy?.name ?? defaultActor.name)
              : valueToText(property, row.values[property.id])
      if (text !== '' && !(property.type === 'checkbox' && text === 'false')) values[property.name] = text
    }
    return { id: row.id, values }
  }

  /** Chained automations stop at this depth so a loop cannot run away. */
  const MAX_AUTOMATION_DEPTH = 3
  let automationDepth = 0

  /** Fires rowAdded and propertyEdited automations after a successful batch. Never fails the original edit. */
  const dispatchTriggers = async (id: string, result: Extract<DatabaseEditResult, { ok: true }>): Promise<void> => {
    if (automationDepth >= MAX_AUTOMATION_DEPTH) return
    if (result.rowsAdded.length === 0 && result.editedProperties === undefined) return
    const db = await store.getDatabase(id)
    const automations = (db?.schema.automations ?? []).filter((a) => a.enabled)
    if (automations.length === 0) return
    automationDepth += 1
    try {
      for (const automation of automations) {
        if (automation.trigger.type === 'rowAdded') {
          for (const rid of result.rowsAdded) {
            const row = await store.getRow(id, rid)
            await runActionSteps(api, automation.action, {
              databaseId: id,
              rowId: rid,
              ...(row ? { row } : {}),
            })
          }
        } else if (automation.trigger.type === 'propertyEdited') {
          for (const [rid, props] of Object.entries(result.editedProperties ?? {})) {
            if (!props.includes(automation.trigger.property)) continue
            const row = await store.getRow(id, rid)
            if (automation.trigger.value !== undefined) {
              const actual = row?.values[automation.trigger.property]
              if (JSON.stringify(actual ?? null) !== JSON.stringify(automation.trigger.value)) continue
            }
            await runActionSteps(api, automation.action, {
              databaseId: id,
              rowId: rid,
              ...(row ? { row } : {}),
            })
          }
        }
      }
    } catch {
      // An automation must never fail the edit that fired it.
    } finally {
      automationDepth -= 1
    }
  }

  const api: DatabaseEngine = {
    store,
    async createDatabase(opts = {}) {
      const id = opts.id ?? newId('db')
      const schema = newDatabaseSchema(opts.title ?? '')
      const stored = await store.putDatabase(id, schema, { expectedRevision: null })
      return { id, schema: stored.schema }
    },
    async duplicateDatabase(id, opts = {}) {
      return serial(id, async () => {
        const source = await load(id)
        const target = opts.newId ?? newId('db')
        const schema: DatabaseSchema = {
          ...source.schema,
          title: opts.title ?? `${source.schema.title} copy`,
          dataSourceId: newId('d'),
          locked: false,
        }
        await store.putDatabase(target, schema, { expectedRevision: null })
        if (opts.withRows) {
          const rows = (await store.listRows(id)).filter((r) => r.trashedAt === undefined || r.trashedAt === null)
          const idMap = new Map(rows.map((r) => [r.id, newId('r')]))
          for (const property of schema.properties)
            if (property.type === 'unique_id') await store.allocateUniqueId(target, property.id)
          const writes = rows.map((r) => ({
            id: idMap.get(r.id) ?? r.id,
            values: r.values,
            ...(r.icon ? { icon: r.icon } : {}),
            expectedRevision: null,
          }))
          if (writes.length) await store.putRows(target, writes)
          // Keep the id counters ahead of the numbers already used.
          for (const property of schema.properties) {
            if (property.type !== 'unique_id') continue
            const used = Math.max(0, ...rows.map((r) => (r.values[property.id] as number | undefined) ?? 0))
            for (let n = 1; n < used; n++) await store.allocateUniqueId(target, property.id)
          }
        }
        return target
      })
    },
    schema: (id) => load(id),
    edit: async (id, request) => {
      const result = await serial(id, () => applyBatch(id, request))
      if (result.ok && result.replayed !== true) await dispatchTriggers(id, result)
      return result
    },
    row: (id, rowId) => store.getRow(id, rowId),
    async query(id, request = {}) {
      const db = await load(id)
      const stored = (await store.listRows(id)).filter((r) => r.trashedAt === undefined || r.trashedAt === null)
      const at = request.now ?? clock()
      const computed = await resolveComputed(store, id, db.schema, stored, at, 0, defaultActor)
      const rows = computed.rows
      const saved = request.viewId ? db.schema.views.find((v) => v.id === request.viewId) : db.schema.views[0]
      if (request.viewId && !saved) throw new Refusal('unknown_view', `No view "${request.viewId}".`)
      const view = { ...(saved ?? defaultView('table')), ...(request.view ?? {}) } as View
      const result = queryView(computed.schema, rows, view, { now: at }, request.filter ?? null)
      const offset = Math.max(0, request.offset ?? 0)
      const limit = Math.max(0, Math.min(request.limit ?? 200, 5000))
      const page = result.rows.slice(offset, offset + limit)
      const reads = page.map((r) => readRow(computed.schema, r))
      const titleName = db.schema.properties.find((p) => p.type === 'title')?.name ?? ''
      const compact = reads
        .map((r) => {
          const rest = Object.entries(r.values).filter(([k]) => k !== titleName)
          return `[${r.id}] ${r.values[titleName] ?? ''}${rest.length ? ' | ' + rest.map(([k, v]) => `${k}: ${v}`).join(' | ') : ''}`
        })
        .join('\n')
      const slim = (g: RowGroup) => ({ key: g.key, label: g.label, rowIds: g.rows.map((r) => r.id) })
      return {
        revision: db.revision,
        total: result.rows.length,
        rows: reads,
        groups: result.groups
          ? result.groups.map((g) => ({ ...slim(g), ...(g.sub ? { sub: g.sub.map(slim) } : {}) }))
          : null,
        calculations: result.calculations,
        truncated: offset + page.length < result.rows.length,
        compact,
      }
    },
    canUndo: (id) => (undoStacks.get(id)?.length ?? 0) > 0,
    canRedo: (id) => (redoStacks.get(id)?.length ?? 0) > 0,
    undo: (id) =>
      serial(id, async () => {
        const stack = undoStacks.get(id) ?? []
        const entry = stack[stack.length - 1]
        if (!entry)
          return {
            ok: false,
            errors: [{ code: 'nothing_to_undo', message: 'This engine has no applied batch to undo.' }],
          }
        try {
          const db = await load(id)
          if (entry.schemaAfterRevision !== null && db.revision !== entry.schemaAfterRevision)
            throw new Refusal(
              'changed_since',
              'The database changed after that batch, so it cannot be undone without losing those changes.',
            )
          for (const [rid, rev] of entry.rowsAfterRevision) {
            const now = await store.getRow(id, rid)
            if ((now?.revision ?? null) !== rev)
              throw new Refusal(
                'changed_since',
                'A row changed after that batch, so it cannot be undone without losing those changes.',
              )
          }
          const restore: RowWrite[] = []
          const drop: string[] = []
          const redoBefore = new Map<string, StoredRow | null>()
          for (const [rid, before] of entry.rowsBefore) {
            const now = await store.getRow(id, rid)
            redoBefore.set(rid, now)
            if (before)
              restore.push({
                id: rid,
                values: before.values,
                rank: before.rank ?? null,
                icon: before.icon ?? null,
                cover: before.cover ?? null,
                reactions: before.reactions ?? null,
                trashedAt: before.trashedAt ?? null,
                expectedRevision: now ? now.revision : null,
              })
            else if (now) drop.push(rid)
          }
          let restoredSchema: StoredDatabase | null = null
          if (entry.schemaBefore)
            restoredSchema = await store.putDatabase(id, entry.schemaBefore.schema, { expectedRevision: db.revision })
          const written = restore.length ? await store.putRows(id, restore) : []
          if (drop.length) await store.removeRows(id, drop)
          stack.pop()
          const redoAfterRev = new Map<string, number | null>()
          const redoAfterRows = new Map<string, StoredRow | null>()
          for (const row of written) {
            redoAfterRev.set(row.id, row.revision)
            redoAfterRows.set(row.id, row)
          }
          for (const rid of drop) {
            redoAfterRev.set(rid, null)
            redoAfterRows.set(rid, null)
          }
          const rstack = redoStacks.get(id) ?? []
          rstack.push({
            schemaBefore: restoredSchema ? db : null,
            schemaAfter: restoredSchema,
            schemaAfterRevision: restoredSchema ? restoredSchema.revision : null,
            rowsBefore: redoBefore,
            rowsAfter: redoAfterRows,
            rowsAfterRevision: redoAfterRev,
          })
          if (rstack.length > LOG_LIMIT) rstack.shift()
          redoStacks.set(id, rstack)
          const after = await load(id)
          return {
            ok: true as const,
            revision: after.revision,
            rowsAdded: restore.filter((r) => !entry.rowsAfterRevision.get(r.id)).map((r) => r.id),
            rowsChanged: restore.filter((r) => entry.rowsAfterRevision.get(r.id)).map((r) => r.id),
            rowsDeleted: drop,
            propertyIds: [],
            viewIds: [],
          }
        } catch (error) {
          return { ok: false as const, errors: [fromThrow(error)] }
        }
      }),
    redo: (id) =>
      serial(id, async () => {
        const rstack = redoStacks.get(id) ?? []
        const entry = rstack[rstack.length - 1]
        if (!entry)
          return {
            ok: false,
            errors: [{ code: 'nothing_to_redo', message: 'This engine has no undone batch to redo.' }],
          }
        try {
          const db = await load(id)
          if (entry.schemaAfterRevision !== null && db.revision !== entry.schemaAfterRevision)
            throw new Refusal(
              'changed_since',
              'The database changed after that undo, so it cannot be redone without losing those changes.',
            )
          for (const [rid, rev] of entry.rowsAfterRevision) {
            const now = await store.getRow(id, rid)
            if ((now?.revision ?? null) !== rev)
              throw new Refusal(
                'changed_since',
                'A row changed after that undo, so it cannot be redone without losing those changes.',
              )
          }
          const restore: RowWrite[] = []
          const drop: string[] = []
          const undoBefore = new Map<string, StoredRow | null>()
          for (const [rid, target] of entry.rowsBefore) {
            const now = await store.getRow(id, rid)
            undoBefore.set(rid, now)
            if (target)
              restore.push({
                id: rid,
                values: target.values,
                rank: target.rank ?? null,
                icon: target.icon ?? null,
                cover: target.cover ?? null,
                reactions: target.reactions ?? null,
                trashedAt: target.trashedAt ?? null,
                expectedRevision: now ? now.revision : null,
              })
            else if (now) drop.push(rid)
          }
          let redoneSchema: StoredDatabase | null = null
          if (entry.schemaBefore)
            redoneSchema = await store.putDatabase(id, entry.schemaBefore.schema, { expectedRevision: db.revision })
          const written = restore.length ? await store.putRows(id, restore) : []
          if (drop.length) await store.removeRows(id, drop)
          rstack.pop()
          const undoAfterRev = new Map<string, number | null>()
          const undoAfterRows = new Map<string, StoredRow | null>()
          for (const row of written) {
            undoAfterRev.set(row.id, row.revision)
            undoAfterRows.set(row.id, row)
          }
          for (const rid of drop) {
            undoAfterRev.set(rid, null)
            undoAfterRows.set(rid, null)
          }
          const ustack = undoStacks.get(id) ?? []
          ustack.push({
            schemaBefore: redoneSchema ? db : null,
            schemaAfter: redoneSchema,
            schemaAfterRevision: redoneSchema ? redoneSchema.revision : null,
            rowsBefore: undoBefore,
            rowsAfter: undoAfterRows,
            rowsAfterRevision: undoAfterRev,
          })
          if (ustack.length > LOG_LIMIT) ustack.shift()
          undoStacks.set(id, ustack)
          const after = await load(id)
          return {
            ok: true as const,
            revision: after.revision,
            rowsAdded: restore.filter((r) => !entry.rowsAfterRevision.get(r.id)).map((r) => r.id),
            rowsChanged: restore.filter((r) => entry.rowsAfterRevision.get(r.id)).map((r) => r.id),
            rowsDeleted: drop,
            propertyIds: [],
            viewIds: [],
          }
        } catch (error) {
          return { ok: false as const, errors: [fromThrow(error)] }
        }
      }),
    runAutomation: async (id, automationId, hooks = {}) => {
      const db = await store.getDatabase(id)
      const automation = db?.schema.automations.find((a) => a.id === automationId)
      if (!automation) return { ok: false, error: `No automation "${automationId}".` }
      automationDepth += 1
      try {
        return await runActionSteps(api, automation.action, { databaseId: id }, hooks)
      } finally {
        automationDepth -= 1
      }
    },
    runButton: async (id, rowId, propertyId, hooks = {}) => {
      const db = await store.getDatabase(id)
      const property = db?.schema.properties.find((p) => p.id === propertyId && p.type === 'button')
      if (!property) return { ok: false, error: 'No such button.' }
      const row = await store.getRow(id, rowId)
      if (!row) return { ok: false, error: `No row "${rowId}".` }
      const config = property.config as PropertyConfigs['button']
      return runActionSteps(api, config.action, { databaseId: id, rowId, row }, hooks, config.confirm)
    },
    instantiateTemplate: async (id, templateId, actor) => {
      const db = await store.getDatabase(id)
      if (!db?.schema.templates.some((t) => t.id === templateId))
        return { ok: false, error: `No template "${templateId}".` }
      const added = await api.edit(id, { steps: [{ op: 'addRow', templateId }], ...(actor ? { actor } : {}) })
      if (!added.ok) return { ok: false, error: added.errors.map((e) => e.message).join(' ') }
      const rowId = added.rowsAdded[0]
      if (!rowId) return { ok: false, error: 'No row was added.' }
      const stamped = await api.edit(id, {
        steps: [{ op: 'updateTemplate', id: templateId, changes: { lastRunAt: Date.now() } }],
      })
      if (!stamped.ok) return { ok: false, error: stamped.errors.map((e) => e.message).join(' ') }
      return { ok: true, rowId }
    },
  }
  return api
}
