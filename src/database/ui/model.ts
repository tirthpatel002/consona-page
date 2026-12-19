import { NO_VALUE_OPS, cellValue, matchesFilter } from '../query'
import { valueToText } from '../schema'
import { formatDateText } from './dateFormat'
import type {
  Color,
  DatabaseSchema,
  FilterCondition,
  FilterNode,
  NumberFormat,
  Property,
  StoredRow,
  View,
  ViewColumn,
} from '../types'

/** Width a new column gets. The title is wider: a project name has to fit without cutting. */
export const TITLE_COLUMN_WIDTH = 280
export const DEFAULT_COLUMN_WIDTH = 200
export const defaultColumnWidth = (property: Property): number =>
  property.type === 'title' ? TITLE_COLUMN_WIDTH : DEFAULT_COLUMN_WIDTH
export const MIN_COLUMN_WIDTH = 60
export const MAX_COLUMN_WIDTH = 800

/** Minimum legible width for a column by property type and header name so labels, chips, avatars, and buttons never crush. */
export const minColumnWidth = (property: Property): number => {
  const nameMin = Math.min(180, Math.ceil(property.name.length * 7.5 + 42))
  let typeMin: number
  switch (property.type) {
    case 'person':
    case 'created_by':
    case 'last_edited_by':
      typeMin = 140
      break
    case 'select':
    case 'status':
    case 'multi_select':
    case 'date':
    case 'created_time':
    case 'last_edited_time':
      typeMin = 120
      break
    case 'button':
      typeMin = 110
      break
    case 'verification':
      typeMin = 130
      break
    default:
      typeMin = MIN_COLUMN_WIDTH
      break
  }
  return Math.max(typeMin, nameMin)
}

export interface ColumnState {
  readonly property: Property
  readonly visible: boolean
  readonly width: number
  /** Per-column text wrapping override; falls back to `view.wrapCells` when unset. */
  readonly wrap?: boolean
  /** The stored property when `property` is its worked-out stand-in (formula, rollup, relation). */
  readonly source?: Property
}

/** Columns in view order: listed ones first, then properties the view does not mention (visible). The title is always visible. */
export function columnsFor(schema: DatabaseSchema, view: View): ColumnState[] {
  const byId = new Map(schema.properties.map((p) => [p.id, p]))
  const seen = new Set<string>()
  const out: ColumnState[] = []
  for (const c of view.columns) {
    const property = byId.get(c.property)
    if (!property || seen.has(c.property)) continue
    seen.add(c.property)
    out.push({
      property,
      visible: property.type === 'title' ? true : c.visible,
      width: clampWidth(c.width ?? defaultColumnWidth(property), minColumnWidth(property)),
      ...(c.wrap !== undefined ? { wrap: c.wrap } : {}),
    })
  }
  for (const property of schema.properties) {
    if (!seen.has(property.id)) out.push({ property, visible: true, width: defaultColumnWidth(property) })
  }
  // The title leads when the view does not say otherwise.
  const titleAt = out.findIndex((c) => c.property.type === 'title')
  if (titleAt > 0 && !view.columns.some((c) => c.property === out[titleAt]?.property.id)) {
    const [title] = out.splice(titleAt, 1)
    if (title) out.unshift(title)
  }
  return out
}

export const clampWidth = (width: number, min = MIN_COLUMN_WIDTH): number =>
  Math.min(MAX_COLUMN_WIDTH, Math.max(min, Math.round(width)))

const toViewColumns = (cols: readonly ColumnState[]): ViewColumn[] =>
  cols.map((c) => ({
    property: c.property.id,
    visible: c.visible,
    width: c.width,
    ...(c.wrap !== undefined ? { wrap: c.wrap } : {}),
  }))

export function setColumnWidth(cols: readonly ColumnState[], id: string, width: number): ViewColumn[] {
  return toViewColumns(
    cols.map((c) =>
      c.property.id === id ? { ...c, width: clampWidth(width, minColumnWidth(c.source ?? c.property)) } : c,
    ),
  )
}

export function setColumnVisible(cols: readonly ColumnState[], id: string, visible: boolean): ViewColumn[] {
  return toViewColumns(cols.map((c) => (c.property.id === id && c.property.type !== 'title' ? { ...c, visible } : c)))
}

export function setColumnWrap(cols: readonly ColumnState[], id: string, wrap: boolean): ViewColumn[] {
  return toViewColumns(cols.map((c) => (c.property.id === id ? { ...c, wrap } : c)))
}

export function moveColumn(cols: readonly ColumnState[], id: string, toIndex: number): ViewColumn[] {
  const next = [...cols]
  const from = next.findIndex((c) => c.property.id === id)
  if (from < 0) return toViewColumns(cols)
  const [moved] = next.splice(from, 1)
  if (moved) next.splice(Math.min(Math.max(toIndex, 0), next.length), 0, moved)
  return toViewColumns(next)
}

// ---- search -------------------------------------------------------------------------------------------------

/** Rows whose visible text contains every word of `term` (case-insensitive). */
export function searchRows(schema: DatabaseSchema, rows: readonly StoredRow[], term: string): StoredRow[] {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...rows]
  return rows.filter((row) => {
    const hay = schema.properties
      .map((p) => valueToText(p, cellValue(p, row)))
      .join('\n')
      .toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}

// ---- conditional color --------------------------------------------------------------------------------------

export interface RowColors {
  readonly row: Color | null
  readonly rowText?: Color | null
  readonly cells: Readonly<Record<string, Color>>
  readonly cellTexts?: Readonly<Record<string, Color>>
}

/** Later rules win over earlier ones, so a rule listed last can override. */
export function colorsFor(schema: DatabaseSchema, view: View, row: StoredRow, now: number): RowColors {
  let rowColor: Color | null = null
  let rowText: Color | null = null
  const cells: Record<string, Color> = {}
  const cellTexts: Record<string, Color> = {}
  for (const rule of view.colors) {
    let matches: boolean
    try {
      matches = matchesFilter(schema, rule.filter, row, { now })
    } catch {
      matches = false
    }
    if (!matches) continue
    if (rule.target === 'row') {
      rowColor = rule.color
      if (rule.textColor) rowText = rule.textColor
    } else {
      cells[rule.target.property] = rule.color
      if (rule.textColor) cellTexts[rule.target.property] = rule.textColor
    }
  }
  return {
    row: rowColor,
    ...(rowText ? { rowText } : {}),
    cells,
    ...(Object.keys(cellTexts).length > 0 ? { cellTexts } : {}),
  }
}

// ---- quick filters ------------------------------------------------------------------------------------------

/** Whether a filter node is a single condition rather than a group. */
export const isConditionNode = (node: FilterNode): node is FilterCondition => 'property' in node

/** The flat list of conditions a view filter holds when it is a single AND of conditions (what the filter panel edits). */
export function flatConditions(filter: FilterNode | null): FilterCondition[] | null {
  if (!filter) return []
  if (isConditionNode(filter)) return [filter]
  if ('and' in filter && filter.and.every(isConditionNode)) return [...(filter.and as FilterCondition[])]
  return null
}

export const conditionsToFilter = (conditions: readonly FilterCondition[]): FilterNode | null =>
  conditions.length === 0 ? null : { and: conditions }

/** A filter tree in group form: a lone condition or an empty filter becomes a group with one or no children. */
export function asFilterGroup(node: FilterNode | null): FilterNode {
  if (!node) return { and: [] }
  if (isConditionNode(node)) return { and: [node] }
  return node
}

/** Children of a filter group. */
export const groupChildren = (node: FilterNode): readonly FilterNode[] =>
  isConditionNode(node) ? [node] : 'and' in node ? node.and : node.or

/** Whether a group joins its children with AND (true) or OR (false). */
export const groupJoinsWithAnd = (node: FilterNode): boolean => !isConditionNode(node) && 'and' in node

/** How many conditions a filter tree holds, at any depth. */
export function countConditions(node: FilterNode | null): number {
  if (!node) return 0
  if (isConditionNode(node)) return 1
  return groupChildren(node).reduce((sum, child) => sum + countConditions(child), 0)
}

const NO_VALUE = NO_VALUE_OPS
export const opNeedsValue = (op: string): boolean => !NO_VALUE.has(op)

export const OP_LABELS: Readonly<Record<string, string>> = {
  equals: 'is',
  not_equals: 'is not',
  contains: 'contains',
  not_contains: 'does not contain',
  starts_with: 'starts with',
  ends_with: 'ends with',
  is_empty: 'is empty',
  is_not_empty: 'is not empty',
  gt: 'is greater than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  before: 'is before',
  after: 'is after',
  on_or_before: 'is on or before',
  on_or_after: 'is on or after',
  today: 'is today',
  tomorrow: 'is tomorrow',
  yesterday: 'is yesterday',
  one_week_ago: 'is one week ago',
  one_week_from_now: 'is one week from now',
  one_month_ago: 'is one month ago',
  one_month_from_now: 'is one month from now',
  past_week: 'is in the past week',
  past_month: 'is in the past month',
  past_year: 'is in the past year',
  this_week: 'is this week',
  this_month: 'is this month',
  this_year: 'is this year',
  next_week: 'is next week',
  next_month: 'is next month',
  next_year: 'is next year',
  in_group: 'is in group',
  not_in_group: 'is not in group',
}

// ---- display ------------------------------------------------------------------------------------------------

const SYMBOL: Partial<Record<NumberFormat, string>> = {
  dollar: '$',
  euro: '€',
  pound: '£',
  yen: '¥',
  rupee: '₹',
  cad: 'CA$',
  aud: 'A$',
  chf: 'CHF ',
  cny: 'CN¥',
}

/** Text for a number cell with the property's format. */
export function formatNumber(value: number, property: Property): string {
  if (property.type !== 'number') return String(value)
  const { format } = property.config
  const n = value
  const body = (x: number) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 1e6) / 1e6))
  if (format === 'percent') return `${body(n)}%`
  if (format === 'number_with_commas') return n.toLocaleString('en-US', { maximumFractionDigits: 6 })
  const symbol = SYMBOL[format]
  if (symbol) return `${symbol}${n.toLocaleString('en-US', { maximumFractionDigits: 6 })}`
  return body(n)
}

/** Share of a number toward its bar or ring, 0 to 1. The property's divide-by value is the full mark. */
export function progressOf(value: number, property: Property): number {
  if (property.type !== 'number') return 0
  const full = property.config.divideBy > 0 ? property.config.divideBy : 100
  return Math.min(1, Math.max(0, value / full))
}

export function displayText(property: Property, row: StoredRow): string {
  const value = cellValue(property, row)
  if (property.type === 'number' && typeof value === 'number') return formatNumber(value, property)
  if (property.type === 'date')
    return formatDateText(
      value as { start: string; end?: string } | undefined,
      property.config.dateFormat ? { format: property.config.dateFormat } : undefined,
    )
  if (property.type === 'created_time' || property.type === 'last_edited_time') {
    return new Date(String(value)).toISOString().slice(0, 16).replace('T', ' ')
  }
  return valueToText(property, value)
}

/** The properties a card may show: everything but the title and the property the view groups by. */
export function cardPropertyChoices(schema: DatabaseSchema, view: View): readonly Property[] {
  return schema.properties.filter(
    (p) => p.type !== 'title' && p.id !== view.group?.property && p.id !== view.subGroup?.property,
  )
}

/**
 * The card-property list after ticking or unticking one. An unset option means "all of them", so the first
 * change has to write the full list out before it can remove anything.
 */
export function toggleCardProperty(
  current: readonly string[] | null,
  choices: readonly Property[],
  id: string,
  checked: boolean,
): readonly string[] {
  const base = current ?? choices.map((p) => p.id)
  if (checked) return base.includes(id) ? base : [...base, id]
  return base.filter((x) => x !== id)
}

// ---- manual order -------------------------------------------------------------------------------------------

/**
 * Where a dragged row lands when it is dropped on `target`, above or below it.
 * Returns null when the row would not move.
 */
export function moveTarget(
  ids: readonly string[],
  dragged: string,
  target: string,
  below: boolean,
): { id: string; before: string | null } | null {
  if (dragged === target) return null
  const rest = ids.filter((id) => id !== dragged)
  const at = rest.indexOf(target)
  if (at < 0) return null
  const before = below ? (rest[at + 1] ?? null) : (rest[at] ?? null)
  if (before === dragged) return null
  const from = ids.indexOf(dragged)
  const to = before === null ? rest.length : rest.indexOf(before)
  if (from === to) return null
  return { id: dragged, before }
}
