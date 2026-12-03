import { makeProperty, removeProperty } from './schema'
import type { DatabaseStore } from './store'
import type { DatabaseSchema, Property, PropertyValue, StoredRow } from './types'

/**
 * Two-way relations. A relation property with a `reverseId` has a partner property in the target database;
 * both always list each other's rows. These helpers keep the partner in step after a batch commits.
 */
interface RelationConfig {
  readonly targetDatabaseId: string
  readonly reverseId: string | null
  readonly limitOne: boolean
}
export const relationConfig = (p: Property): RelationConfig => p.config as unknown as RelationConfig
const isRelation = (p: Property) => p.type === 'relation'
const idsOf = (values: Readonly<Record<string, PropertyValue>> | undefined, propId: string): readonly string[] => {
  const v = values?.[propId]
  return Array.isArray(v) ? (v as readonly string[]) : []
}

/** The partner property for a relation being added to the same database it points at. */
export function selfReverse(databaseId: string, schema: DatabaseSchema, property: Property): Property | null {
  const c = relationConfig(property)
  if (c.reverseId === null || c.targetDatabaseId !== databaseId) return null
  return makeProperty(
    `Related to ${schema.title || 'Untitled'} (${property.name})`,
    'relation',
    { targetDatabaseId: c.targetDatabaseId, reverseId: property.id, limitOne: false },
    c.reverseId,
  )
}

/** Creates the partner property in another database when it does not exist yet. */
export async function ensureReverse(
  store: DatabaseStore,
  sourceId: string,
  sourceTitle: string,
  property: Property,
): Promise<void> {
  const c = relationConfig(property)
  if (c.reverseId === null || c.targetDatabaseId === sourceId) return
  const target = await store.getDatabase(c.targetDatabaseId)
  if (!target) return
  if (target.schema.properties.some((p) => p.id === c.reverseId)) return
  const partner = makeProperty(
    `Related to ${sourceTitle || 'Untitled'} (${property.name})`,
    'relation',
    { targetDatabaseId: sourceId, reverseId: property.id, limitOne: false },
    c.reverseId,
  )
  await store.putDatabase(c.targetDatabaseId, { ...target.schema, properties: [...target.schema.properties, partner] })
}

/** Removes the partner of a relation that was removed (and the values it held). */
export async function removeReverse(store: DatabaseStore, property: Property): Promise<void> {
  const c = relationConfig(property)
  if (c.reverseId === null) return
  const target = await store.getDatabase(c.targetDatabaseId)
  if (!target) return
  const reverseId = c.reverseId
  if (!target.schema.properties.some((p) => p.id === reverseId)) return
  const schema = removeProperty(target.schema, reverseId)
  await store.putDatabase(c.targetDatabaseId, schema)
  const rows = await store.listRows(c.targetDatabaseId)
  const writes = rows
    .filter((r) => r.values[reverseId] !== undefined)
    .map((r) => ({ id: r.id, values: Object.fromEntries(Object.entries(r.values).filter(([k]) => k !== reverseId)) }))
  if (writes.length) await store.putRows(c.targetDatabaseId, writes)
}

/**
 * Mirrors the relation changes of a committed batch into the partner properties.
 * `before` holds the earlier rows (null when new); `after` the new values (null when deleted).
 */
export async function syncRelations(
  store: DatabaseStore,
  databaseId: string,
  schema: DatabaseSchema,
  changes: ReadonlyArray<{
    id: string
    before: StoredRow | null
    after: Readonly<Record<string, PropertyValue>> | null
  }>,
): Promise<void> {
  const relations = schema.properties.filter((p) => isRelation(p) && relationConfig(p).reverseId !== null)
  if (!relations.length || !changes.length) return
  for (const property of relations) {
    const c = relationConfig(property)
    const reverseId = c.reverseId
    if (reverseId === null) continue
    const adds = new Map<string, Set<string>>()
    const drops = new Map<string, Set<string>>()
    const note = (map: Map<string, Set<string>>, target: string, source: string) => {
      const set = map.get(target) ?? new Set<string>()
      set.add(source)
      map.set(target, set)
    }
    for (const ch of changes) {
      const was = new Set(idsOf(ch.before?.values, property.id))
      const now = new Set(ch.after ? idsOf(ch.after, property.id) : [])
      for (const t of now) if (!was.has(t)) note(adds, t, ch.id)
      for (const t of was) if (!now.has(t)) note(drops, t, ch.id)
    }
    const touched = new Set([...adds.keys(), ...drops.keys()])
    const writes: { id: string; values: Record<string, PropertyValue> }[] = []
    for (const rowId of touched) {
      const row = await store.getRow(c.targetDatabaseId, rowId)
      if (!row) continue
      let list = idsOf(row.values, reverseId).filter((x) => !drops.get(rowId)?.has(x))
      for (const s of adds.get(rowId) ?? []) if (!list.includes(s)) list = [...list, s]
      const rest = Object.fromEntries(Object.entries(row.values).filter(([k]) => k !== reverseId))
      writes.push({ id: rowId, values: list.length ? { ...rest, [reverseId]: list } : rest })
    }
    if (writes.length) await store.putRows(c.targetDatabaseId, writes)
  }
  void databaseId
}
