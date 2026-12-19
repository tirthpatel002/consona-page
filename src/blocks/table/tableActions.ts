import type { ChainedCommands, Editor } from '@tiptap/core'
import { defineOperation, type BlockToolbarAction, type BlockToolbarMenu } from '../../editor/core'
import { findSelectedTable, hasHeaderColumn, isInHeaderRow, leadingHeaderRows } from './tableQueries'
import { canConvertTableToDatabase, runConvertTableToDatabase, TABLE_BG_COLORS, TABLE_TEXT_COLORS } from './tableStyle'

export type TableAction = BlockToolbarAction
export type TableMenu = BlockToolbarMenu

/** Runs one named table command (one editor command → one undo step). */
export const tableCommand = defineOperation(
  'tableCommand',
  (chain, _id: string, apply: (chain: ChainedCommands) => ChainedCommands) => apply(chain),
)

const action = (
  id: string,
  label: string,
  title: string,
  apply: (chain: ChainedCommands) => ChainedCommands,
  extra: Pick<TableAction, 'danger' | 'isActive'> & { readonly when?: (editor: Editor) => boolean } = {},
): TableAction => ({
  id,
  label,
  title,
  danger: extra.danger,
  isActive: extra.isActive,
  can: (editor) => (extra.when?.(editor) ?? true) && apply(editor.can().chain()).run(),
  run: (editor) => void tableCommand.run(editor, `table:${id}`, apply),
})

const hasHeaderRow = (editor: Editor) => {
  const table = findSelectedTable(editor.state)
  return table !== null && leadingHeaderRows(table.node) > 0
}

const isHeaderColumnActive = (editor: Editor) => {
  const table = findSelectedTable(editor.state)
  return table !== null && hasHeaderColumn(table.node)
}

const isFitWidthActive = (editor: Editor) => {
  const table = findSelectedTable(editor.state)
  return table !== null && Boolean(table.node.attrs.fitWidth)
}

// Every action is one editor command → one undo step.
export const tableMenus: readonly TableMenu[] = [
  {
    id: 'add',
    label: 'Add',
    title: 'Add a row or column',
    sections: [
      [
        action('row-above', 'Row above', 'Insert row above', (c) => c.addRowBefore()),
        action('row-below', 'Row below', 'Insert row below', (c) => c.addRowAfter()),
        action('col-left', 'Column left', 'Insert column left', (c) => c.addColumnBefore()),
        action('col-right', 'Column right', 'Insert column right', (c) => c.addColumnAfter()),
      ],
    ],
  },
  {
    id: 'remove',
    label: 'Remove',
    title: 'Remove a row, a column or the table',
    sections: [
      [
        action('delete-row', 'Row', 'Delete row', (c) => c.deleteRow()),
        action('delete-col', 'Column', 'Delete column', (c) => c.deleteColumn()),
      ],
      [action('delete-table', 'Delete table', 'Delete the whole table', (c) => c.deleteTable(), { danger: true })],
    ],
  },
  {
    id: 'move',
    label: 'Move',
    title: 'Move the column or row',
    sections: [
      [
        action('move-col-left', 'Column left', 'Move column left', (c) => c.moveTableColumnBy(-1)),
        action('move-col-right', 'Column right', 'Move column right', (c) => c.moveTableColumnBy(1)),
      ],
      [
        action('move-row-up', 'Row up', 'Move row up', (c) => c.moveTableRowBy(-1)),
        action('move-row-down', 'Row down', 'Move row down', (c) => c.moveTableRowBy(1)),
      ],
    ],
  },
  {
    id: 'sort',
    label: 'Sort',
    title: 'Sort rows by this column',
    // Always in the toolbar, like Add and Move: its items disable outside a header row (and the header
    // chevrons open it too), so the control set does not change shape with the selection.
    sections: [
      [
        action(
          'sort-asc',
          'Ascending (A→Z)',
          'Sort rows by this column, ascending',
          (c) => c.sortTableByColumn('asc'),
          {
            when: (editor) => isInHeaderRow(editor.state),
          },
        ),
        action(
          'sort-desc',
          'Descending (Z→A)',
          'Sort rows by this column, descending',
          (c) => c.sortTableByColumn('desc'),
          { when: (editor) => isInHeaderRow(editor.state) },
        ),
      ],
    ],
  },
]

export const convertToDatabaseAction: TableAction = {
  id: 'convert-to-database',
  label: 'Convert to database',
  title: 'Extract table into a structured database',
  can: (editor) => canConvertTableToDatabase(editor),
  run: (editor) => {
    runConvertTableToDatabase(editor)
  },
}

export const tableStyleMenus: readonly TableMenu[] = [
  {
    id: 'color',
    label: 'Color',
    title: 'Set cell, row, or column colors',
    sections: [
      TABLE_BG_COLORS.map((color) =>
        action(`cell-bg-${color.id}`, `Cell: ${color.name}`, `Set cell background to ${color.name}`, (c) =>
          c.setTableCellColor('cell', { backgroundColor: color.value }),
        ),
      ),
      TABLE_TEXT_COLORS.map((color) =>
        action(`cell-text-${color.id}`, `Text: ${color.name}`, `Set cell text color to ${color.name}`, (c) =>
          c.setTableCellColor('cell', { textColor: color.value }),
        ),
      ),
      [
        action('row-bg-gray', 'Row: Gray tint', 'Tint the entire row gray', (c) =>
          c.setTableCellColor('row', { backgroundColor: 'var(--page-tint-gray)' }),
        ),
        action('row-bg-blue', 'Row: Blue tint', 'Tint the entire row blue', (c) =>
          c.setTableCellColor('row', { backgroundColor: 'var(--page-tint-blue)' }),
        ),
        action('row-bg-clear', 'Row: Clear color', 'Clear colors for the entire row', (c) =>
          c.setTableCellColor('row', { backgroundColor: null, textColor: null }),
        ),
      ],
      [
        action('col-bg-gray', 'Column: Gray tint', 'Tint the entire column gray', (c) =>
          c.setTableCellColor('column', { backgroundColor: 'var(--page-tint-gray)' }),
        ),
        action('col-bg-blue', 'Column: Blue tint', 'Tint the entire column blue', (c) =>
          c.setTableCellColor('column', { backgroundColor: 'var(--page-tint-blue)' }),
        ),
        action('col-bg-clear', 'Column: Clear color', 'Clear colors for the entire column', (c) =>
          c.setTableCellColor('column', { backgroundColor: null, textColor: null }),
        ),
      ],
    ],
  },
  {
    id: 'layout',
    label: 'Layout',
    title: 'Column sizing and conversion',
    sections: [
      [
        action('distribute-cols', 'Distribute columns evenly', 'Make all columns equal width', (c) =>
          c.distributeTableColumns(),
        ),
        action(
          'fit-width',
          'Fit to page width',
          'Fit table cleanly to the page column width',
          (c) => c.fitTableToWidth(),
          { isActive: isFitWidthActive },
        ),
      ],
      [convertToDatabaseAction],
    ],
  },
]

export const headerRowAction = action('header-row', 'Header', 'Toggle header row', (c) => c.toggleHeaderRow(), {
  isActive: hasHeaderRow,
})
export const headerColumnAction = action(
  'header-column',
  'Header col',
  'Toggle header column',
  (c) => c.toggleHeaderColumn(),
  {
    isActive: isHeaderColumnActive,
  },
)
export const mergeAction = action('merge', 'Merge', 'Merge selected cells', (c) => c.mergeCells())
export const splitAction = action('split', 'Split', 'Split merged cell', (c) => c.splitCell())

export const allTableActions: readonly TableAction[] = [
  ...tableMenus.flatMap((menu) => menu.sections.flat()),
  ...tableStyleMenus.flatMap((menu) => menu.sections.flat()),
  headerRowAction,
  headerColumnAction,
  mergeAction,
  splitAction,
]

/** The single contextual cell button: Merge wins for a mergeable multi-cell selection, else Split, else none. */
export function cellMergeAction(canMerge: boolean, canSplit: boolean): 'merge' | 'split' | null {
  if (canMerge) return 'merge'
  return canSplit ? 'split' : null
}
