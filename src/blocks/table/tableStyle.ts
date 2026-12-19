import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { isInTable, selectedRect, TableMap } from '@tiptap/pm/tables'
import type { DatabaseHost } from '../../database/ui/host'
import { BLOCK_NODE_NAME } from '../../editor/core'
import { findSelectedTable, leadingHeaderRows } from './tableQueries'

export interface TableColorOption {
  readonly id: string
  readonly name: string
  readonly value: string | null
}

export const TABLE_BG_COLORS: readonly TableColorOption[] = [
  { id: 'none', name: 'Default background', value: null },
  { id: 'gray', name: 'Gray', value: 'var(--page-tint-gray)' },
  { id: 'blue', name: 'Blue', value: 'var(--page-tint-blue)' },
  { id: 'green', name: 'Green', value: 'var(--page-tint-green)' },
  { id: 'yellow', name: 'Yellow', value: 'var(--page-tint-yellow)' },
  { id: 'orange', name: 'Orange', value: 'var(--page-tint-orange)' },
  { id: 'pink', name: 'Pink', value: 'var(--page-tint-pink)' },
  { id: 'purple', name: 'Purple', value: 'var(--page-tint-purple)' },
  { id: 'red', name: 'Red', value: 'var(--page-tint-red)' },
]

export const TABLE_TEXT_COLORS: readonly TableColorOption[] = [
  { id: 'none', name: 'Default text', value: null },
  { id: 'gray', name: 'Gray text', value: '#787774' },
  { id: 'blue', name: 'Blue text', value: '#337ea9' },
  { id: 'green', name: 'Green text', value: '#448361' },
  { id: 'yellow', name: 'Yellow text', value: '#cb912f' },
  { id: 'orange', name: 'Orange text', value: '#d9730d' },
  { id: 'pink', name: 'Pink text', value: '#c14c8a' },
  { id: 'purple', name: 'Purple text', value: '#9065b0' },
  { id: 'red', name: 'Red text', value: '#d44c47' },
]

const HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/
const TOKEN_COLOR = /^var\(--page-[a-z0-9-]+\)$/

/** Validates cell color attributes so arbitrary CSS injection cannot be persisted or rendered. */
export function isSafeTableColor(value: unknown): value is string {
  return typeof value === 'string' && (HEX_COLOR.test(value) || TOKEN_COLOR.test(value))
}

export type TableColorScope = 'cell' | 'row' | 'column'

export interface CellColorPatch {
  readonly backgroundColor?: string | null
  readonly textColor?: string | null
}

/** Applies background and/or text colors to the selected cell(s), row(s), or column(s) in one transaction. */
export function setTableCellColorTransaction(
  state: EditorState,
  scope: TableColorScope,
  patch: CellColorPatch,
): Transaction | null {
  if (!isInTable(state)) return null
  const rect = selectedRect(state)
  const { map, table, tableStart } = rect

  const startRow = scope === 'column' ? 0 : rect.top
  const endRow = scope === 'column' ? map.height : rect.bottom
  const startCol = scope === 'row' ? 0 : rect.left
  const endCol = scope === 'row' ? map.width : rect.right

  const offsets = new Set<number>()
  for (let row = startRow; row < endRow; row += 1) {
    for (let col = startCol; col < endCol; col += 1) {
      const offset = map.map[row * map.width + col]
      if (offset !== undefined) offsets.add(offset)
    }
  }
  if (offsets.size === 0) return null

  const tr = state.tr
  let changed = false
  for (const offset of offsets) {
    const cell = table.nodeAt(offset)
    if (!cell) continue
    const pos = tableStart + offset
    const nextAttrs = { ...cell.attrs }
    if ('backgroundColor' in patch) {
      const nextBg =
        patch.backgroundColor === null ? null : isSafeTableColor(patch.backgroundColor) ? patch.backgroundColor : null
      if (nextAttrs.backgroundColor !== nextBg) {
        nextAttrs.backgroundColor = nextBg
        changed = true
      }
    }
    if ('textColor' in patch) {
      const nextText = patch.textColor === null ? null : isSafeTableColor(patch.textColor) ? patch.textColor : null
      if (nextAttrs.textColor !== nextText) {
        nextAttrs.textColor = nextText
        changed = true
      }
    }
    if (changed) tr.setNodeMarkup(pos, undefined, nextAttrs)
  }
  return changed ? tr : null
}

const DEFAULT_EVEN_COL_PX = 160

/** Sets every column in the selected table to an equal width in one undoable transaction. */
export function distributeColumnsTransaction(state: EditorState, cellMinWidth = 64): Transaction | null {
  const found = findSelectedTable(state)
  if (!found) return null
  const { pos: tablePos, node: table } = found
  const map = TableMap.get(table)
  if (map.width <= 0) return null

  const colWidths = new Array<number>(map.width).fill(0)
  for (let row = 0; row < map.height; row += 1) {
    for (let col = 0; col < map.width; col += 1) {
      const offset = map.map[row * map.width + col]
      if (offset === undefined) continue
      const cell = table.nodeAt(offset)
      const cw = Array.isArray(cell?.attrs.colwidth) ? (cell.attrs.colwidth as (number | null)[]) : null
      if (!cw) continue
      const spanStart = map.findCell(offset).left
      const w = cw[col - spanStart]
      if (typeof w === 'number' && w > 0 && colWidths[col] === 0) colWidths[col] = w
    }
  }

  const totalWidth = colWidths.reduce((sum, w) => sum + (w > 0 ? w : DEFAULT_EVEN_COL_PX), 0)
  const equalWidth = Math.max(cellMinWidth, Math.round(totalWidth / map.width))

  const tr = state.tr
  const seen = new Set<number>()
  for (const offset of map.map) {
    if (seen.has(offset)) continue
    seen.add(offset)
    const cell = table.nodeAt(offset)
    if (!cell) continue
    const colspan = typeof cell.attrs.colspan === 'number' && cell.attrs.colspan > 0 ? cell.attrs.colspan : 1
    const nextWidths = Array.from({ length: colspan }, () => equalWidth)
    tr.setNodeMarkup(tablePos + 1 + offset, undefined, { ...cell.attrs, colwidth: nextWidths })
  }
  if (table.attrs.fitWidth) {
    tr.setNodeAttribute(tablePos, 'fitWidth', false)
  }
  return tr
}

/** Clears custom pixel column widths and marks the table to fit the page column width evenly. */
export function fitTableToWidthTransaction(state: EditorState): Transaction | null {
  const found = findSelectedTable(state)
  if (!found) return null
  const { pos: tablePos, node: table } = found
  const map = TableMap.get(table)

  const tr = state.tr
  const seen = new Set<number>()
  for (const offset of map.map) {
    if (seen.has(offset)) continue
    seen.add(offset)
    const cell = table.nodeAt(offset)
    if (!cell) continue
    if (cell.attrs.colwidth !== null && cell.attrs.colwidth !== undefined) {
      tr.setNodeMarkup(tablePos + 1 + offset, undefined, { ...cell.attrs, colwidth: null })
    }
  }
  tr.setNodeAttribute(tablePos, 'fitWidth', true)
  return tr
}

export type InferredColumnType = 'title' | 'text' | 'number' | 'checkbox' | 'url'

export interface ExtractedTableColumn {
  readonly id: string
  readonly name: string
  readonly type: InferredColumnType
}

export interface ExtractedTableDatabase {
  readonly columns: readonly ExtractedTableColumn[]
  readonly rows: readonly Readonly<Record<string, string | number | boolean | null>>[]
}

const NUMERIC_VALUE = /^-?\d+(?:\.\d+)?$/
const HTTP_URL_VALUE = /^https?:\/\/\S+$/i
const BOOL_TRUE = /^(?:true|yes|✓|✔|☑)$/i
const BOOL_FALSE = /^(?:false|no|☐)$/i

function inferColumnType(values: readonly string[], isFirst: boolean): InferredColumnType {
  if (isFirst) return 'title'
  const nonEmpty = values.map((v) => v.trim()).filter((v) => v.length > 0)
  if (nonEmpty.length === 0) return 'text'
  if (nonEmpty.every((v) => NUMERIC_VALUE.test(v))) return 'number'
  if (nonEmpty.every((v) => HTTP_URL_VALUE.test(v))) return 'url'
  if (nonEmpty.every((v) => BOOL_TRUE.test(v) || BOOL_FALSE.test(v))) return 'checkbox'
  return 'text'
}

function coerceCellValue(raw: string, type: InferredColumnType): string | number | boolean | null {
  const trimmed = raw.trim()
  if (type === 'title') return trimmed
  if (trimmed.length === 0) return null
  if (type === 'number') {
    const num = Number(trimmed)
    return Number.isFinite(num) ? num : null
  }
  if (type === 'checkbox') return BOOL_TRUE.test(trimmed)
  return trimmed
}

/** Extracts header row + body rows from a native ProseMirror table into structured database schema and rows. */
export function extractTableDatabaseData(table: PMNode): ExtractedTableDatabase {
  const map = TableMap.get(table)
  const colCount = map.width
  if (colCount === 0 || map.height === 0) return { columns: [], rows: [] }

  const headerRows = leadingHeaderRows(table)
  const hasHeader = headerRows > 0
  const bodyStartRow = hasHeader ? headerRows : 0

  const cellText = (row: number, col: number): string => {
    const offset = map.map[row * colCount + col]
    if (offset === undefined) return ''
    const cell = table.nodeAt(offset)
    return cell ? cell.textContent.trim() : ''
  }

  const usedNames = new Set<string>()
  const columnNames: string[] = []
  for (let col = 0; col < colCount; col += 1) {
    const base = (hasHeader ? cellText(0, col) : '') || `Column ${col + 1}`
    let unique = base
    let suffix = 2
    while (usedNames.has(unique.toLowerCase())) {
      unique = `${base} ${suffix}`
      suffix += 1
    }
    usedNames.add(unique.toLowerCase())
    columnNames.push(unique)
  }

  const rawCols: string[][] = Array.from({ length: colCount }, () => [])
  for (let row = bodyStartRow; row < map.height; row += 1) {
    for (let col = 0; col < colCount; col += 1) {
      rawCols[col]?.push(cellText(row, col))
    }
  }

  const columns: ExtractedTableColumn[] = columnNames.map((name, col) => ({
    id: `col_${col + 1}`,
    name,
    type: inferColumnType(rawCols[col] ?? [], col === 0),
  }))

  const rows: Record<string, string | number | boolean | null>[] = []
  for (let rowIdx = 0; rowIdx < map.height - bodyStartRow; rowIdx += 1) {
    const rowObj: Record<string, string | number | boolean | null> = {}
    for (let col = 0; col < colCount; col += 1) {
      const column = columns[col]
      if (!column) continue
      rowObj[column.id] = coerceCellValue(rawCols[col]?.[rowIdx] ?? '', column.type)
    }
    rows.push(rowObj)
  }

  return { columns, rows }
}

export interface ConvertTableToDatabaseContext {
  readonly editor: Editor
  readonly pos: number
  readonly node: PMNode
}

export type ConvertTableToDatabaseHandler = (
  data: ExtractedTableDatabase,
  context: ConvertTableToDatabaseContext,
) => unknown

let convertHandler: ConvertTableToDatabaseHandler | null = null
let tableDatabaseHost: DatabaseHost | null = null

/** Registers the host callback invoked when the user clicks "Convert to database" on a native table. */
export function registerTableConvertToDatabase(handler: ConvertTableToDatabaseHandler | null): void {
  convertHandler = handler
}

/** Optionally provides a DatabaseHost so "Convert to database" can create & embed a live database directly. */
export function registerTableDatabaseHost(host: DatabaseHost | null): void {
  tableDatabaseHost = host
}

export function getTableConvertToDatabaseHandler(): ConvertTableToDatabaseHandler | null {
  return convertHandler
}

export function canConvertTableToDatabase(editor: Editor): boolean {
  return findSelectedTable(editor.state) !== null && (convertHandler !== null || tableDatabaseHost !== null)
}

/** Creates a live database populated with extracted table columns/rows and replaces the table with a database block. */
export async function convertTableWithDatabaseHost(
  extracted: ExtractedTableDatabase,
  context: ConvertTableToDatabaseContext,
  host: DatabaseHost,
): Promise<string | null> {
  if (extracted.columns.length === 0) return null
  const databaseId = `db_${typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID().slice(0, 12) : Date.now().toString(36)}`
  const created = await host.engine.createDatabase({ id: databaseId })
  const titleProp = created.schema.properties.find((prop) => prop.type === 'title')
  const titleCol = extracted.columns[0]

  const propIdByColId = new Map<string, string>()
  const steps: Parameters<DatabaseHost['engine']['edit']>[1]['steps'] extends readonly (infer S)[] ? S[] : never = []

  if (titleProp && titleCol) {
    propIdByColId.set(titleCol.id, titleProp.id)
    if (titleCol.name !== titleProp.name) {
      steps.push({ op: 'renameProperty', id: titleProp.id, name: titleCol.name })
    }
  }

  for (const col of extracted.columns.slice(1)) {
    const propId = col.id
    propIdByColId.set(col.id, propId)
    steps.push({
      op: 'addProperty',
      id: propId,
      name: col.name,
      type: col.type === 'title' ? 'text' : col.type,
    })
  }

  for (const row of extracted.rows) {
    const values: Record<string, unknown> = {}
    for (const [colId, value] of Object.entries(row)) {
      const propId = propIdByColId.get(colId)
      if (propId && value !== null) values[propId] = value
    }
    steps.push({ op: 'addRow', values })
  }

  if (steps.length > 0) {
    await host.engine.edit(databaseId, {
      steps,
      ...(host.currentActor ? { actor: host.currentActor } : {}),
    })
  }

  const embedType = context.editor.state.schema.nodes[BLOCK_NODE_NAME]
  if (embedType && !context.editor.isDestroyed) {
    const current = context.editor.state.doc.nodeAt(context.pos)
    if (current && current.type.spec.tableRole === 'table') {
      context.editor.commands.insertContentAt(
        { from: context.pos, to: context.pos + current.nodeSize },
        { type: BLOCK_NODE_NAME, attrs: { blockType: 'database', props: { databaseId } } },
      )
    }
  }
  return databaseId
}

/** Runs the registered "Convert to database" hook or built-in DatabaseHost converter for the selected table. */
export function runConvertTableToDatabase(editor: Editor): boolean {
  const found = findSelectedTable(editor.state)
  if (!found) return false
  const extracted = extractTableDatabaseData(found.node)
  if (extracted.columns.length === 0) return false
  if (convertHandler) {
    void convertHandler(extracted, { editor, pos: found.pos, node: found.node })
    return true
  }
  if (tableDatabaseHost) {
    void convertTableWithDatabaseHost(extracted, { editor, pos: found.pos, node: found.node }, tableDatabaseHost)
    return true
  }
  return false
}
