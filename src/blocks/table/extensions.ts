import { Extension } from '@tiptap/core'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { headerOnlyResizePlugin } from './headerOnlyResize'
import { headerSortPlugin } from './headerSort'
import { NativeTableView } from './NativeTableView'
import type { SortDirection } from './sortRows'
import { reorderHandlesPlugin } from './reorderHandles'
import { sortTableByColumn } from './sortTable'
import { moveColumnBy, moveRowBy } from './tableMoveCommands'
import {
  distributeColumnsTransaction,
  fitTableToWidthTransaction,
  isSafeTableColor,
  runConvertTableToDatabase,
  setTableCellColorTransaction,
  type CellColorPatch,
  type TableColorScope,
} from './tableStyle'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tableMove: {
      /** Moves the selected column one step left (-1) or right (1); one undo step. */
      moveTableColumnBy: (delta: -1 | 1) => ReturnType
      /** Moves the selected body row one step up (-1) or down (1); header rows stay on top. */
      moveTableRowBy: (delta: -1 | 1) => ReturnType
    }
    tableSort: {
      /** Reorders the body rows of the current table by the selected column (undoable). */
      sortTableByColumn: (direction: SortDirection) => ReturnType
    }
    tableEnhancements: {
      /** Sets background and/or text color on selected cell(s), row(s), or column(s). */
      setTableCellColor: (scope: TableColorScope, patch: CellColorPatch) => ReturnType
      /** Sets all columns in the current table to an equal width. */
      distributeTableColumns: () => ReturnType
      /** Clears fixed column widths and fits the table to the page column width. */
      fitTableToWidth: () => ReturnType
      /** Extracts the current table into database schema/rows and invokes the registered host converter. */
      convertTableToDatabase: () => ReturnType
    }
  }
}

const cellColorAttributes = {
  backgroundColor: {
    default: null,
    parseHTML: (element: HTMLElement) => {
      const value = element.getAttribute('data-bg-color')
      return isSafeTableColor(value) ? value : null
    },
    renderHTML: (attrs: Record<string, unknown>) => {
      const bg = isSafeTableColor(attrs.backgroundColor) ? attrs.backgroundColor : null
      const text = isSafeTableColor(attrs.textColor) ? attrs.textColor : null
      const styleParts: string[] = []
      if (bg) styleParts.push(`background-color: ${bg}`)
      if (text) styleParts.push(`color: ${text}`)
      return {
        ...(bg ? { 'data-bg-color': bg } : {}),
        ...(styleParts.length > 0 ? { style: styleParts.join('; ') } : {}),
      }
    },
  },
  textColor: {
    default: null,
    parseHTML: (element: HTMLElement) => {
      const value = element.getAttribute('data-text-color')
      return isSafeTableColor(value) ? value : null
    },
    renderHTML: (attrs: Record<string, unknown>) => {
      const text = isSafeTableColor(attrs.textColor) ? attrs.textColor : null
      return text ? { 'data-text-color': text } : {}
    },
  },
}

const StyledTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellColorAttributes,
    }
  },
})

const StyledTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellColorAttributes,
    }
  },
})

/** Tiptap's table node with our node view (toolbar slot, hover + strips) and column resizing from header cells only. */
const NativeTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      fitWidth: {
        default: false,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-fit-width') === 'true',
        renderHTML: (attrs: Record<string, unknown>) => (attrs.fitWidth ? { 'data-fit-width': 'true' } : {}),
      },
    }
  },
  addNodeView() {
    const { cellMinWidth } = this.options
    return ({ node, view, getPos }) =>
      new NativeTableView(node, cellMinWidth, view, typeof getPos === 'function' ? getPos : undefined)
  },
  addProseMirrorPlugins() {
    // The guard must see mouse events before columnResizing (plugin order = handler order).
    return [headerOnlyResizePlugin(), ...(this.parent?.() ?? [])]
  },
}).configure({
  resizable: true,
  cellMinWidth: 64,
  lastColumnResizable: true,
  // Keep real NodeSelections of the table (gutter handle click / drag); otherwise they become CellSelections.
  allowTableNodeSelection: true,
  HTMLAttributes: { class: 'native-table__table' },
})

const TableMove = Extension.create({
  name: 'tableMove',
  addProseMirrorPlugins: () => [reorderHandlesPlugin()],
  addCommands() {
    return {
      moveTableColumnBy:
        (delta) =>
        ({ state, dispatch }) =>
          moveColumnBy(delta)(state, dispatch),
      moveTableRowBy:
        (delta) =>
        ({ state, dispatch }) =>
          moveRowBy(delta)(state, dispatch),
    }
  },
})

const TableSort = Extension.create({
  name: 'tableSort',
  addProseMirrorPlugins: () => [headerSortPlugin()],
  addCommands() {
    return {
      sortTableByColumn:
        (direction) =>
        ({ state, dispatch }) =>
          sortTableByColumn(direction)(state, dispatch),
    }
  },
})

const TableEnhancements = Extension.create({
  name: 'tableEnhancements',
  addCommands() {
    return {
      setTableCellColor:
        (scope, patch) =>
        ({ state, dispatch }) => {
          const tr = setTableCellColorTransaction(state, scope, patch)
          if (!tr) return false
          if (dispatch) dispatch(tr)
          return true
        },
      distributeTableColumns:
        () =>
        ({ state, dispatch }) => {
          const tr = distributeColumnsTransaction(state, 64)
          if (!tr) return false
          if (dispatch) dispatch(tr)
          return true
        },
      fitTableToWidth:
        () =>
        ({ state, dispatch }) => {
          const tr = fitTableToWidthTransaction(state)
          if (!tr) return false
          if (dispatch) dispatch(tr)
          return true
        },
      convertTableToDatabase:
        () =>
        ({ editor }) =>
          runConvertTableToDatabase(editor),
    }
  },
})

/**
 * When the whole table is node-selected (after a gutter-handle click), pressing inside a cell would make
 * ProseMirror start dragging the selected node. Put the caret in the cell first, so text selection
 * wins and only the handle drags.
 */
const TableDragGuard = Extension.create({
  name: 'tableDragGuard',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('tableDragGuard'),
        props: {
          handleDOMEvents: {
            mousedown(view, event) {
              const { selection } = view.state
              if (!(selection instanceof NodeSelection) || selection.node.type.spec.tableRole !== 'table') return false
              if (!(event.target instanceof Element) || !event.target.closest('td, th')) return false
              const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
              if (!hit) return false
              view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(hit.pos))))
              return false
            },
          },
        },
      }),
    ]
  },
})

export const tableExtensions = [
  NativeTable,
  TableRow,
  StyledTableHeader,
  StyledTableCell,
  TableSort,
  TableMove,
  TableEnhancements,
  TableDragGuard,
]
