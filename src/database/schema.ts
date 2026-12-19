import { isPropertyType, propertyType, type Parsed } from './properties'
import {
  DATABASE_FORMAT,
  MAX_PROPERTIES,
  VIEW_LAYOUTS,
  type DatabaseSchema,
  type Property,
  type PropertyConfigs,
  type PropertyType,
  type PropertyValue,
  type PropertyValues,
  type View,
  type ViewLayout,
} from './types'

/** A short random id: a letter then nine base36 characters. */
export function newId(prefix = 'p'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9))
  return prefix + Array.from(bytes, (byte) => (byte % 36).toString(36)).join('')
}

export class DatabaseSchemaError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'DatabaseSchemaError'
    this.code = code
  }
}
const fail = (code: string, message: string): never => {
  throw new DatabaseSchemaError(code, message)
}

export function defaultView(layout: ViewLayout = 'table', name?: string): View {
  return {
    id: newId('v'),
    name: name ?? (layout === 'table' ? 'Table' : layout[0]?.toUpperCase() + layout.slice(1)),
    layout,
    filter: null,
    sorts: [],
    group: null,
    subGroup: null,
    columns: [],
    calculations: {},
    colors: [],
    openPagesIn: layout === 'table' || layout === 'list' ? 'side' : 'center',
    wrapCells: false,
    frozenColumns: 0,
    showVerticalLines: true,
    options: {},
  }
}

/** A new database: one title property named "Name" and one table view. */
export function newDatabaseSchema(title = ''): DatabaseSchema {
  return {
    title,
    dataSourceId: newId('d'),
    properties: [{ id: 'title', name: 'Name', type: 'title', config: {} }],
    views: [defaultView('table')],
    automations: [],
    templates: [],
    locked: false,
  }
}

/** Builds a property with its type's default settings (or the settings given, checked). */
export function makeProperty<T extends PropertyType>(
  name: string,
  type: T,
  config?: Partial<PropertyConfigs[T]>,
  id: string = newId(),
): Property {
  const def = propertyType(type)
  const parsed = def.parseConfig(config === undefined ? undefined : { ...def.defaultConfig(), ...config })
  if (!parsed.ok) return fail('invalid_config', parsed.message)
  return { id, name, type, config: parsed.value } as Property
}

export const getProperty = (schema: DatabaseSchema, id: string): Property | undefined =>
  schema.properties.find((p) => p.id === id)

export const titleProperty = (schema: DatabaseSchema): Property => {
  const found = schema.properties.find((p) => p.type === 'title')
  if (!found) return fail('no_title', 'The database has no title property.')
  return found
}

// ---- validation ---------------------------------------------------------------------------------------

const ID = /^[A-Za-z0-9_-]{1,64}$/

/** Throws DatabaseSchemaError unless the schema is internally consistent. Returns the same object. */
export function validateSchema(schema: DatabaseSchema): DatabaseSchema {
  if (typeof schema.title !== 'string' || schema.title.length > 2_000)
    fail('invalid_title', 'The database title is too long.')
  if (schema.description !== undefined && (typeof schema.description !== 'string' || schema.description.length > 4_000))
    fail('invalid_title', 'The database description is too long.')
  if (schema.icon !== undefined && (typeof schema.icon !== 'string' || schema.icon.length > 32))
    fail('invalid_title', 'The database icon is too long.')
  if (schema.showTitle !== undefined && typeof schema.showTitle !== 'boolean')
    fail('invalid_title', 'showTitle must be a boolean.')
  if (!ID.test(schema.dataSourceId)) fail('invalid_data_source', 'The data source id is not valid.')
  if (schema.properties.length > MAX_PROPERTIES)
    fail('too_many_properties', `A database can have at most ${String(MAX_PROPERTIES)} properties.`)
  const ids = new Set<string>()
  const names = new Set<string>()
  let titles = 0
  for (const property of schema.properties) {
    if (!ID.test(property.id)) fail('invalid_property', `"${property.id}" is not a valid property id.`)
    if (!isPropertyType(property.type)) fail('invalid_property', `Unknown property type "${String(property.type)}".`)
    if (property.name.trim() === '' || property.name.length > 200)
      fail('invalid_property', 'Property names are 1 to 200 characters.')
    if (ids.has(property.id)) fail('duplicate_property', `Duplicate property id "${property.id}".`)
    const key = property.name.trim().toLowerCase()
    if (names.has(key)) fail('duplicate_name', `There is already a property named "${property.name}".`)
    ids.add(property.id)
    names.add(key)
    if (property.type === 'title') titles += 1
    const config = (propertyType(property.type).parseConfig as (raw: unknown) => Parsed<unknown>)(property.config)
    if (!config.ok) fail('invalid_config', `${property.name}: ${config.message}`)
  }
  for (const property of schema.properties) {
    if (property.type !== 'rollup') continue
    const through = schema.properties.find((p) => p.id === property.config.relation)
    if (through?.type !== 'relation')
      fail('invalid_config', `${property.name}: choose a relation property of this database.`)
  }
  if (titles !== 1) fail('no_title', 'A database has exactly one title property.')
  const viewIds = new Set<string>()
  for (const view of schema.views) {
    if (!ID.test(view.id) || viewIds.has(view.id)) fail('invalid_view', 'View ids must be unique.')
    viewIds.add(view.id)
    if (!(VIEW_LAYOUTS as readonly string[]).includes(view.layout))
      fail('invalid_view', `Unknown view layout "${view.layout}".`)
    if (view.name.length > 200) fail('invalid_view', 'View names are up to 200 characters.')
    if (
      view.rowDensity !== undefined &&
      view.rowDensity !== 'compact' &&
      view.rowDensity !== 'default' &&
      view.rowDensity !== 'comfortable'
    ) {
      fail('invalid_view', `Unknown row density "${String(view.rowDensity)}".`)
    }
    for (const column of view.columns) {
      if (column.wrap !== undefined && typeof column.wrap !== 'boolean') {
        fail('invalid_view', 'Column wrap must be a boolean.')
      }
    }
  }
  return schema
}

// ---- schema edits (pure: each returns a new schema) ------------------------------------------------------

const assertName = (schema: DatabaseSchema, name: string, exceptId?: string) => {
  const key = name.trim().toLowerCase()
  if (key === '') fail('invalid_property', 'A property needs a name.')
  if (schema.properties.some((p) => p.id !== exceptId && p.name.trim().toLowerCase() === key))
    fail('duplicate_name', `There is already a property named "${name}".`)
}

export function addProperty(schema: DatabaseSchema, property: Property): DatabaseSchema {
  if (property.type === 'title') fail('title_exists', 'A database has exactly one title property.')
  assertName(schema, property.name)
  return validateSchema({ ...schema, properties: [...schema.properties, property] })
}

export function renameProperty(schema: DatabaseSchema, id: string, name: string): DatabaseSchema {
  if (!getProperty(schema, id)) return fail('unknown_property', `No property "${id}".`)
  assertName(schema, name, id)
  return validateSchema({
    ...schema,
    properties: schema.properties.map((p) => (p.id === id ? ({ ...p, name } as Property) : p)),
  })
}

export function updatePropertyConfig(schema: DatabaseSchema, id: string, config: unknown): DatabaseSchema {
  const property = getProperty(schema, id)
  if (!property) return fail('unknown_property', `No property "${id}".`)
  const parsed = (propertyType(property.type).parseConfig as (raw: unknown) => Parsed<unknown>)(config)
  if (!parsed.ok) return fail('invalid_config', parsed.message)
  return validateSchema({
    ...schema,
    properties: schema.properties.map((p) => (p.id === id ? ({ ...p, config: parsed.value } as Property) : p)),
  })
}

/** Removes a property. The title cannot be removed. Views drop their references to it. */
export function removeProperty(schema: DatabaseSchema, id: string): DatabaseSchema {
  const property = getProperty(schema, id)
  if (!property) return fail('unknown_property', `No property "${id}".`)
  if (property.type === 'title') return fail('title_required', 'The title property cannot be deleted.')
  // Rollups read through a relation, so they go with it.
  const gone = new Set([
    id,
    ...schema.properties.filter((p) => p.type === 'rollup' && p.config.relation === id).map((p) => p.id),
  ])
  return validateSchema({
    ...schema,
    properties: schema.properties.filter((p) => !gone.has(p.id)),
    views: schema.views.map((view) => [...gone].reduce((v, g) => stripPropertyFromView(v, g), view)),
  })
}

function filterMentions(node: View['filter'], id: string): boolean {
  if (!node) return false
  if ('and' in node) return node.and.some((n) => filterMentions(n, id))
  if ('or' in node) return node.or.some((n) => filterMentions(n, id))
  return node.property === id
}
function pruneFilter(node: View['filter'], id: string): View['filter'] {
  if (!node) return null
  if ('and' in node) {
    const kept = node.and.map((n) => pruneFilter(n, id)).filter((n): n is NonNullable<View['filter']> => n !== null)
    return kept.length ? { and: kept } : null
  }
  if ('or' in node) {
    const kept = node.or.map((n) => pruneFilter(n, id)).filter((n): n is NonNullable<View['filter']> => n !== null)
    return kept.length ? { or: kept } : null
  }
  return node.property === id ? null : node
}

function stripPropertyFromView(view: View, id: string): View {
  const calculations = Object.fromEntries(Object.entries(view.calculations).filter(([key]) => key !== id))
  return {
    ...view,
    filter: filterMentions(view.filter, id) ? pruneFilter(view.filter, id) : view.filter,
    sorts: view.sorts.filter((s) => s.property !== id),
    group: view.group?.property === id ? null : view.group,
    subGroup: view.subGroup?.property === id ? null : view.subGroup,
    columns: view.columns.filter((c) => c.property !== id),
    calculations,
    colors: view.colors.filter(
      (c) => !filterMentions(c.filter, id) && !(typeof c.target === 'object' && c.target.property === id),
    ),
  }
}

export function reorderProperty(schema: DatabaseSchema, id: string, toIndex: number): DatabaseSchema {
  const from = schema.properties.findIndex((p) => p.id === id)
  if (from < 0) return fail('unknown_property', `No property "${id}".`)
  const list = [...schema.properties]
  const [moved] = list.splice(from, 1)
  if (!moved) return schema
  list.splice(Math.max(0, Math.min(list.length, toIndex)), 0, moved)
  return { ...schema, properties: list }
}

// ---- values ---------------------------------------------------------------------------------------------

/**
 * Checks a row's stored values against the schema and returns the normalized copy. Unknown properties,
 * computed properties and invalid values are errors. Properties set to their empty value are dropped.
 */
export function parseRowValues(
  schema: DatabaseSchema,
  values: Readonly<Record<string, unknown>>,
  options: { readonly allowReadOnly?: boolean } = {},
): Record<string, PropertyValue> {
  const out: Record<string, PropertyValue> = {}
  for (const [id, raw] of Object.entries(values)) {
    const property = getProperty(schema, id)
    if (!property) return fail('unknown_property', `No property "${id}".`)
    const def = propertyType(property.type)
    if (def.computed) return fail('computed_property', `"${property.name}" is filled in automatically.`)
    if (def.readOnly && options.allowReadOnly !== true)
      return fail('read_only_property', `"${property.name}" cannot be edited.`)
    const parsed = (def.parseValue as (raw: unknown, config: unknown) => Parsed<unknown>)(raw, property.config)
    if (!parsed.ok) return fail('invalid_value', `${property.name}: ${parsed.message}`)
    if (!(def.isEmpty as (v: unknown) => boolean)(parsed.value)) out[id] = parsed.value as PropertyValue
  }
  return out
}

/** Best-effort conversion of a stored value when a property changes type. Returns undefined to clear it. */
export function convertValue(
  from: Property,
  to: Property,
  value: PropertyValue | undefined,
): PropertyValue | undefined {
  if (value === undefined) return undefined
  const text = valueToText(from, value)
  const def = propertyType(to.type)
  if (def.computed) return undefined
  const attempt = (candidate: unknown): PropertyValue | undefined => {
    const parsed = (def.parseValue as (raw: unknown, config: unknown) => Parsed<unknown>)(candidate, to.config)
    return parsed.ok && !(def.isEmpty as (v: unknown) => boolean)(parsed.value)
      ? (parsed.value as PropertyValue)
      : undefined
  }
  switch (to.type) {
    case 'title':
    case 'text':
    case 'url':
    case 'email':
    case 'phone':
      return attempt(text)
    case 'number': {
      const n = Number(text.replace(/,/g, ''))
      return text.trim() === '' || Number.isNaN(n) ? undefined : attempt(n)
    }
    case 'checkbox':
      return attempt(from.type === 'checkbox' ? value : /^(true|yes|1|checked|x)$/i.test(text.trim()))
    case 'select':
    case 'status': {
      const option = (to.config as PropertyConfigs['select']).options.find(
        (o) => o.name.toLowerCase() === text.trim().toLowerCase(),
      )
      return option ? attempt(option.id) : undefined
    }
    case 'multi_select': {
      const names = text.split(',').map((s) => s.trim().toLowerCase())
      const ids = (to.config as PropertyConfigs['multi_select']).options
        .filter((o) => names.includes(o.name.toLowerCase()))
        .map((o) => o.id)
      return attempt(ids)
    }
    case 'date':
      return from.type === 'date' ? attempt(value) : attempt(text.trim() === '' ? null : { start: text.trim() })
    case 'files':
      return from.type === 'files' ? attempt(value) : undefined
    case 'place':
      return from.type === 'place' ? attempt(value) : text.trim() === '' ? undefined : attempt({ name: text.trim() })
    case 'unique_id':
    case 'formula':
    case 'relation':
    case 'rollup':
      return undefined
    case 'verification':
      return from.type === 'verification'
        ? attempt(value)
        : /^(verified|true|yes|1)$/i.test(text.trim())
          ? attempt({ state: 'verified' })
          : undefined
  }
}

/** A plain-text rendering of a stored value, used for conversion, search and text filters. */
export function valueToText(property: Property, value: PropertyValue | undefined): string {
  if (value === undefined) return ''
  switch (property.type) {
    case 'select':
    case 'status':
      return property.config.options.find((o) => o.id === value)?.name ?? ''
    case 'multi_select':
      return (value as PropertyValues['multi_select'])
        .map((id) => property.config.options.find((o) => o.id === id)?.name ?? '')
        .filter(Boolean)
        .join(', ')
    case 'date': {
      const d = value as NonNullable<PropertyValues['date']>
      return d.end ? `${d.start} → ${d.end}` : d.start
    }
    case 'checkbox':
      return value === true ? 'true' : 'false'
    case 'files':
      return (value as PropertyValues['files']).map((f) => f.name).join(', ')
    case 'place': {
      const p = value as PropertyValues['place']
      return [p.name, p.address].filter(Boolean).join(', ')
    }
    // A relation and a person are both written as ids in one place and as names in another: a stored row can
    // hold either shape, so read both. A crash here took the whole CSV export down, and an unread shape used to
    // export as "[object Object]".
    case 'relation':
    case 'person':
    case 'created_by':
    case 'last_edited_by': {
      const names = (raw: unknown): string => {
        if (typeof raw === 'string') return raw
        if (!Array.isArray(raw)) return ''
        return raw
          .map((entry) => (typeof entry === 'string' ? entry : String((entry as { name?: unknown })?.name ?? '')))
          .filter(Boolean)
          .join(', ')
      }
      return names(value)
    }
    case 'unique_id':
      return property.config.prefix === '' ? String(value) : `${property.config.prefix}-${String(value)}`
    case 'verification': {
      const v = value as PropertyValues['verification']
      if (!v) return ''
      if (v.state !== 'verified') return 'Unverified'
      const parts = ['Verified']
      if (v.owner?.name) parts.push(`by ${v.owner.name}`)
      if (v.expiresAt) parts.push(`until ${v.expiresAt.slice(0, 10)}`)
      return parts.join(' ')
    }
    default:
      return String(value)
  }
}

// ---- migration ------------------------------------------------------------------------------------------

export class UnsupportedDatabaseFormatError extends Error {
  readonly id: string
  readonly found: number
  constructor(id: string, found: number) {
    super(
      `Database "${id}" was saved by a newer version (format ${String(found)}; this one reads up to ${String(DATABASE_FORMAT)}).`,
    )
    this.name = 'UnsupportedDatabaseFormatError'
    this.id = id
    this.found = found
  }
}

export interface RawDatabase {
  readonly id: string
  readonly format?: number
  readonly schema: unknown
  readonly [key: string]: unknown
}
/** `steps[n]` upgrades a record from format n to n + 1. Each step must be safe to run on its own output. */
export type DatabaseMigration = (record: RawDatabase) => RawDatabase

export const MIGRATIONS: readonly DatabaseMigration[] = [
  // 0: records written before views existed carry no `views` and no `locked`.
  (record) => {
    const schema = (record.schema ?? {}) as Record<string, unknown>
    return {
      ...record,
      format: 1,
      schema: {
        locked: false,
        ...schema,
        views: Array.isArray(schema.views) && schema.views.length ? schema.views : [defaultView('table')],
      },
    }
  },
  // 1: records written before automations and templates existed carry neither.
  (record) => {
    const schema = (record.schema ?? {}) as Record<string, unknown>
    return {
      ...record,
      format: 2,
      schema: {
        ...schema,
        automations: Array.isArray(schema.automations) ? schema.automations : [],
        templates: Array.isArray(schema.templates) ? schema.templates : [],
      },
    }
  },
]

/** Brings a stored database record up to the current format. Throws for a newer or unreadable one. */
export function migrateDatabase(
  record: RawDatabase,
  steps: readonly DatabaseMigration[] = MIGRATIONS,
  target = DATABASE_FORMAT,
): RawDatabase {
  let current: RawDatabase = { ...record, format: record.format ?? 0 }
  const version = current.format as number
  if (!Number.isInteger(version) || version < 0 || version > target)
    throw new UnsupportedDatabaseFormatError(record.id, version)
  while ((current.format as number) < target) {
    const step = steps[current.format as number]
    if (!step) throw new UnsupportedDatabaseFormatError(record.id, current.format as number)
    const next = step(current)
    if ((next.format as number) <= (current.format as number))
      throw new Error('A database migration did not advance the format.')
    current = next
  }
  return current
}
