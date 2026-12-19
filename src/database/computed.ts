import { calculate, cellValue } from './query'
import {
  evaluateExpr,
  FormulaRuntimeError,
  inferFormulaResultType,
  inferResultTypeFromValue,
  isLink,
  isStyled,
  toSpans,
  toText,
  truthy,
  type FDate,
  type FPage,
  type FStyleSpan,
  type FValue,
} from './formula/eval'
import { parseFormula, type Expr } from './formula/parser'
import { makeProperty, titleProperty, valueToText } from './schema'
import {
  LOCAL_AUTHOR,
  type DatabaseSchema,
  type DateValue,
  type FormulaResultType,
  type PersonValue,
  type Property,
  type PropertyValue,
  type StoredRow,
  type VerificationValue,
} from './types'
import type { DatabaseStore } from './store'

export interface RollupOriginalCell {
  readonly property: Property
  readonly rows: readonly StoredRow[]
}

/**
 * Formula, rollup and relation properties are worked out before a view runs. `resolveComputed` returns a derived
 * schema where each of them is an ordinary text, number, checkbox or date column, and rows carrying the worked-out
 * values under the same property ids. Filters, sorts, groups and calculations then need no special cases.
 * The stored rows and schema are never changed.
 */
export interface ComputedResult {
  readonly schema: DatabaseSchema
  readonly rows: readonly StoredRow[]
  /** Formula errors by property id, then row id. Those cells are empty in `rows`. */
  readonly errors: Readonly<Record<string, Readonly<Record<string, string>>>>
  /** Titles of related rows by row id, for showing a relation (`id` to title). */
  readonly titles: ReadonlyMap<string, string>
  /** Rows a relation property can point at, by property id. */
  readonly candidates: Readonly<Record<string, readonly { readonly id: string; readonly title: string }[]>>
  /** Rich formula spans (`style()`, `link()`) by property id then row id. */
  readonly rich?: Readonly<Record<string, Readonly<Record<string, readonly FStyleSpan[]>>>>
  /** Structured target property + related rows for `show_original` rollups, by property id then row id. */
  readonly rollupOriginals?: Readonly<Record<string, Readonly<Record<string, RollupOriginalCell>>>>
}

const MAX_DEPTH = 4
const isComputedType = (p: Property) => p.type === 'formula' || p.type === 'rollup' || p.type === 'relation'

export const hasComputed = (schema: DatabaseSchema): boolean => schema.properties.some(isComputedType)

const dateOf = (ms: number, time: boolean): FDate => ({ kind: 'date', ms, time })
const isoParse = (iso: string): FDate => {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? Date.parse(`${iso}T00:00:00Z`)
    : Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(iso) ? iso : `${iso}Z`)
  return dateOf(ms, iso.length > 10)
}

const isLiveRow = (row: StoredRow): boolean => row.trashedAt === undefined || row.trashedAt === null

export async function resolveComputed(
  store: DatabaseStore,
  databaseId: string,
  schema: DatabaseSchema,
  rows: readonly StoredRow[],
  now: number,
  depth = 0,
  actor?: PersonValue,
): Promise<ComputedResult> {
  const liveRows = rows.filter(isLiveRow)
  if (!hasComputed(schema)) return { schema, rows: liveRows, errors: {}, titles: new Map(), candidates: {} }
  if (depth > MAX_DEPTH) return { schema, rows: liveRows, errors: {}, titles: new Map(), candidates: {} }

  // Related databases, loaded once each (this database comes from the caller).
  type Loaded = { schema: DatabaseSchema; rows: readonly StoredRow[]; resolved: ComputedResult }
  const loaded = new Map<string, Loaded>()
  const load = async (id: string): Promise<Loaded | null> => {
    const found = loaded.get(id)
    if (found) return found
    let entry: Loaded
    if (id === databaseId) {
      entry = {
        schema,
        rows: liveRows,
        resolved: { schema, rows: liveRows, errors: {}, titles: new Map(), candidates: {} },
      }
      loaded.set(id, entry)
      return entry
    }
    const db = await store.getDatabase(id)
    if (!db) return null
    const other = (await store.listRows(id)).filter(isLiveRow)
    // Related databases resolve their own computed columns (one level less deep), so a rollup can read a formula.
    const resolved = await resolveComputed(store, id, db.schema, other, now, depth + 1, actor)
    entry = { schema: db.schema, rows: other, resolved }
    loaded.set(id, entry)
    return entry
  }
  for (const p of schema.properties) if (p.type === 'relation') await load(p.config.targetDatabaseId)

  const titles = new Map<string, string>()
  for (const [id, entry] of loaded) {
    const t = titleProperty(entry.schema)
    for (const r of entry.rows) titles.set(r.id, String(r.values[t.id] ?? ''))
    void id
  }

  const byName = new Map(schema.properties.map((p) => [p.name, p]))
  const derivedProps = new Map<string, Property>()
  const values = new Map<string, Map<string, PropertyValue | undefined>>() // propId -> rowId -> value
  const errors: Record<string, Record<string, string>> = {}
  const rich: Record<string, Record<string, readonly FStyleSpan[]>> = {}
  const rollupOriginals: Record<string, Record<string, RollupOriginalCell>> = {}
  const memo = new Map<string, FValue>()
  const visiting = new Set<string>()
  const formulas = new Map<string, Expr | string>()

  const relatedRows = (row: StoredRow, relation: Property): { target: Loaded | null; rows: StoredRow[] } => {
    if (relation.type !== 'relation') return { target: null, rows: [] }
    const target = loaded.get(relation.config.targetDatabaseId) ?? null
    if (!target) return { target: null, rows: [] }
    const ids = (row.values[relation.id] as readonly string[] | undefined) ?? []
    const byId = new Map(target.resolved.rows.map((r) => [r.id, r]))
    return { target, rows: ids.map((id) => byId.get(id)).filter((r): r is StoredRow => r !== undefined) }
  }

  const rollupValue = (row: StoredRow, p: Property): PropertyValue | undefined => {
    if (p.type !== 'rollup') return undefined
    const relation = schema.properties.find((x) => x.id === p.config.relation)
    if (!relation) return undefined
    const { target, rows: related } = relatedRows(row, relation)
    if (!target) return undefined
    const tp = target.resolved.schema.properties.find((x) => x.id === p.config.property)
    if (!tp) return undefined
    if (p.config.calculation === 'show_original') {
      return (
        related
          .map((r) => valueToText(tp, cellValue(tp, r)))
          .filter(Boolean)
          .join(', ') || undefined
      )
    }
    const result = calculate(tp, related, p.config.calculation)
    if (result === null) return undefined
    if (p.config.calculation === 'earliest' || p.config.calculation === 'latest')
      return { start: String(result) } as DateValue
    return result as PropertyValue
  }

  const toFIn = (row: StoredRow, p: Property, targetLoaded?: Loaded): FValue => {
    switch (p.type) {
      case 'title':
      case 'text':
      case 'url':
      case 'email':
      case 'phone':
        return (row.values[p.id] as string | undefined) ?? ''
      case 'number':
      case 'unique_id':
        return (row.values[p.id] as number | undefined) ?? null
      case 'checkbox':
        return row.values[p.id] === true
      case 'select':
      case 'status':
        return p.config.options.find((o) => o.id === row.values[p.id])?.name ?? null
      case 'multi_select':
        return ((row.values[p.id] as readonly string[] | undefined) ?? []).map(
          (id) => p.config.options.find((o) => o.id === id)?.name ?? '',
        )
      case 'date': {
        const d = row.values[p.id] as DateValue | undefined
        return d ? isoParse(d.start) : null
      }
      case 'created_time':
        return dateOf(row.createdAt, true)
      case 'last_edited_time':
        return dateOf(row.updatedAt, true)
      case 'created_by':
        return row.createdBy?.name ?? actor?.name ?? LOCAL_AUTHOR
      case 'last_edited_by':
        return row.lastEditedBy?.name ?? row.createdBy?.name ?? actor?.name ?? LOCAL_AUTHOR
      case 'person':
        return ((row.values[p.id] as readonly PersonValue[] | undefined) ?? []).map((person) => person.name)
      case 'files':
        return ((row.values[p.id] as readonly { name: string }[] | undefined) ?? []).map((f) => f.name)
      case 'place': {
        const v = row.values[p.id] as { name: string; address?: string } | undefined
        return v ? [v.name, v.address].filter(Boolean).join(', ') : ''
      }
      case 'verification': {
        const v = row.values[p.id] as VerificationValue | null | undefined
        return v?.state === 'verified' ? 'verified' : 'unverified'
      }
      case 'relation': {
        if (targetLoaded) {
          return ((row.values[p.id] as readonly string[] | undefined) ?? []).map((id) => titles.get(id) ?? '')
        }
        const { target, rows: relRows } = relatedRows(row, p)
        const targetByName = target
          ? new Map(target.resolved.schema.properties.map((tp) => [tp.name, tp]))
          : new Map<string, Property>()
        return relRows.map((relRow): FPage => ({
          kind: 'page',
          id: relRow.id,
          title: titles.get(relRow.id) ?? '',
          prop: (name: string): FValue => {
            const tp = targetByName.get(name)
            if (!tp) throw new FormulaRuntimeError(`No property named "${name}".`)
            return toFIn(relRow, tp, target ?? undefined)
          },
        }))
      }
      case 'rollup': {
        if (targetLoaded) return (row.values[p.id] as FValue | undefined) ?? null
        const v = rollupValue(row, p)
        if (v === undefined) return null
        if (typeof v === 'object' && v !== null && 'start' in v) return isoParse((v as DateValue).start)
        return v as FValue
      }
      case 'formula':
        return targetLoaded ? ((row.values[p.id] as FValue | undefined) ?? null) : formulaValue(row, p)
      case 'button':
        return ''
    }
  }
  const toF = (row: StoredRow, p: Property): FValue => toFIn(row, p)

  const formulaValue = (row: StoredRow, p: Property): FValue => {
    if (p.type !== 'formula') return null
    const key = `${row.id}\u0000${p.id}`
    if (memo.has(key)) return memo.get(key) as FValue
    if (visiting.has(key)) throw new FormulaRuntimeError(`"${p.name}" depends on itself.`)
    visiting.add(key)
    try {
      let parsed = formulas.get(p.id)
      if (parsed === undefined) {
        try {
          parsed = p.config.expression.trim() === '' ? '' : parseFormula(p.config.expression)
        } catch (error) {
          parsed = error instanceof Error ? error.message : 'The formula is not valid.'
        }
        formulas.set(p.id, parsed)
      }
      if (parsed === '') return null
      if (typeof parsed === 'string') throw new FormulaRuntimeError(parsed)
      const result = evaluateExpr(parsed, {
        now,
        prop: (name) => {
          const target = byName.get(name)
          if (!target) throw new FormulaRuntimeError(`No property named "${name}".`)
          return toF(row, target)
        },
      })
      if (!result.ok) throw new FormulaRuntimeError(result.message)
      memo.set(key, result.value)
      return result.value
    } finally {
      visiting.delete(key)
    }
  }

  const coerce = (resultType: FormulaResultType, v: FValue): PropertyValue | undefined => {
    if (v === null) return undefined
    switch (resultType) {
      case 'text':
        return toText(v) || undefined
      case 'number':
        if (typeof v === 'number' && Number.isFinite(v)) return v
        if (typeof v === 'boolean') return v ? 1 : 0
        throw new FormulaRuntimeError('This formula should give a number.')
      case 'checkbox':
        return truthy(v)
      case 'date':
        if (typeof v === 'object' && !Array.isArray(v) && 'ms' in v) {
          const d = v as FDate
          return { start: new Date(d.ms).toISOString().slice(0, d.time ? 16 : 10) }
        }
        throw new FormulaRuntimeError('This formula should give a date.')
    }
  }

  for (const p of schema.properties) {
    if (!isComputedType(p)) continue
    const rowValues = new Map<string, PropertyValue | undefined>()
    values.set(p.id, rowValues)
    const perProp: Record<string, string> = {}
    errors[p.id] = perProp
    if (p.type === 'formula') {
      const rawResults = new Map<string, FValue>()
      let sampleValue: FValue = null
      for (const row of liveRows) {
        try {
          const fv = formulaValue(row, p)
          rawResults.set(row.id, fv)
          if (sampleValue === null && fv !== null) sampleValue = fv
        } catch (error) {
          if (!(error instanceof FormulaRuntimeError)) throw error
          perProp[row.id] = error.message
        }
      }
      const inferredType: FormulaResultType =
        p.config.resultType ??
        (sampleValue !== null ? inferResultTypeFromValue(sampleValue) : inferFormulaResultType(p.config.expression))
      derivedProps.set(p.id, makeProperty(p.name, inferredType, undefined, p.id))
      const perRich: Record<string, readonly FStyleSpan[]> = {}
      for (const row of liveRows) {
        if (!rawResults.has(row.id)) continue
        const fv = rawResults.get(row.id) as FValue
        try {
          rowValues.set(row.id, coerce(inferredType, fv))
          if (isStyled(fv) || isLink(fv)) perRich[row.id] = toSpans(fv)
        } catch (error) {
          if (!(error instanceof FormulaRuntimeError)) throw error
          perProp[row.id] = error.message
        }
      }
      if (Object.keys(perRich).length > 0) rich[p.id] = perRich
    } else if (p.type === 'rollup') {
      const c = p.config.calculation
      const type =
        c === 'earliest' || c === 'latest'
          ? 'date'
          : c === 'show_original' || c === 'date_range' || c === 'none'
            ? 'text'
            : 'number'
      derivedProps.set(p.id, makeProperty(p.name, type, undefined, p.id))
      const perOrig: Record<string, RollupOriginalCell> = {}
      const relation = schema.properties.find((x) => x.id === p.config.relation)
      for (const row of liveRows) {
        rowValues.set(row.id, rollupValue(row, p))
        if (c === 'show_original' && relation) {
          const { target, rows: related } = relatedRows(row, relation)
          const tp = target?.resolved.schema.properties.find((x) => x.id === p.config.property)
          if (tp && related.length > 0) perOrig[row.id] = { property: tp, rows: related }
        }
      }
      if (Object.keys(perOrig).length > 0) rollupOriginals[p.id] = perOrig
    } else {
      derivedProps.set(p.id, makeProperty(p.name, 'text', undefined, p.id))
      for (const row of liveRows) {
        const ids = (row.values[p.id] as readonly string[] | undefined) ?? []
        rowValues.set(
          row.id,
          ids
            .map((id) => titles.get(id) ?? '')
            .filter(Boolean)
            .join(', ') || undefined,
        )
      }
    }
  }

  const derivedSchema: DatabaseSchema = {
    ...schema,
    properties: schema.properties.map((p) => derivedProps.get(p.id) ?? p),
  }
  const derivedRows = liveRows.map((row) => {
    const next: Record<string, PropertyValue> = Object.fromEntries(
      Object.entries(row.values).filter(([propId]) => !values.has(propId)),
    )
    for (const [propId, perRow] of values) {
      const v = perRow.get(row.id)
      if (v !== undefined) next[propId] = v
    }
    return { ...row, values: next }
  })
  const candidates: Record<string, { id: string; title: string }[]> = {}
  for (const p of schema.properties) {
    if (p.type !== 'relation') continue
    const target = loaded.get(p.config.targetDatabaseId)
    if (!target) continue
    candidates[p.id] = target.rows.map((r) => ({ id: r.id, title: titles.get(r.id) ?? '' }))
  }
  return {
    schema: derivedSchema,
    rows: derivedRows,
    errors,
    titles,
    candidates,
    ...(Object.keys(rich).length > 0 ? { rich } : {}),
    ...(Object.keys(rollupOriginals).length > 0 ? { rollupOriginals } : {}),
  }
}
