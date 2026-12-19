import { updateColumns } from '@tiptap/extension-table'
import type { Node as PMNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { addColumnAfter, addRowAfter, TableMap } from '@tiptap/pm/tables'
import type { EditorView, NodeView, ViewMutationRecord } from '@tiptap/pm/view'

import { attachCellSpellcheck } from './cellSpellcheck'
import { REORDER_LAYER_ATTR } from './reorderDrag'
import { scrollFadeState } from './scrollFade'

export const TABLE_TOOLBAR_SLOT = 'data-table-toolbar-slot'
export const TABLE_EDGE_ADD_ATTR = 'data-table-edge-add'

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement) => {
  const node = document.createElement(tag)
  node.className = className
  parent?.appendChild(node)
  return node
}

/**
 * DOM node view for the table node (replaces Tiptap's TableView, keeps its column-width logic).
 *
 *   div.native-table
 *     div[data-table-toolbar-slot]   portal target for the contextual toolbar (React)
 *     div.native-table__scroll > table > colgroup + tbody(contentDOM)
 *     button.native-table__edge-add--col  (hover + strip on right edge)
 *     button.native-table__edge-add--row  (hover + strip on bottom edge)
 *
 * Cells are ordinary ProseMirror content inside `tbody`. Moving / the block menu come from the
 * editor's generic block gutter (drag handle), like every other top-level block.
 */

/** A column narrower than this cannot show a word; the table scrolls sideways instead of squeezing it. */
const MIN_COLUMN_PX = 110
/** Floor for the whole table, so a four-column table on a phone keeps readable columns and scrolls. */
export function tableFloor(node: PMNode): string {
  const firstRow = node.firstChild
  let columns = 0
  if (firstRow) {
    firstRow.forEach((cell) => {
      const span = Number(cell.attrs?.colspan ?? 1)
      columns += Number.isFinite(span) && span > 0 ? span : 1
    })
  }
  return `${Math.max(256, columns * MIN_COLUMN_PX)}px`
}

export class NativeTableView implements NodeView {
  readonly dom: HTMLElement
  readonly contentDOM: HTMLElement
  private readonly table: HTMLTableElement
  private readonly colgroup: HTMLTableColElement
  private readonly scroll: HTMLElement
  private readonly resizeObserver: ResizeObserver | null
  private readonly detachSpellcheck: () => void

  constructor(
    private node: PMNode,
    private readonly cellMinWidth: number,
    private readonly view?: EditorView,
    private readonly getPos?: () => number | undefined,
  ) {
    this.dom = el('div', 'native-table')
    this.dom.dataset.blockFeedback = 'shell'
    if (node.attrs.fitWidth) this.dom.dataset.fitWidth = 'true'

    const slot = el('div', 'native-table__toolbar-slot', this.dom)
    slot.contentEditable = 'false'
    slot.setAttribute(TABLE_TOOLBAR_SLOT, '')

    const scroll = el('div', 'native-table__scroll page-block__shell tableWrapper', this.dom)
    this.scroll = scroll
    this.table = el('table', 'native-table__table', scroll)
    this.colgroup = el('colgroup', '', this.table)
    this.applyTableLayout(node)
    this.contentDOM = el('tbody', '', this.table)
    // Non-editable layer for the drag ghost and drop line (ProseMirror ignores it: it is outside contentDOM).
    const layer = el('div', 'native-table__reorder-layer', scroll)
    layer.contentEditable = 'false'
    layer.setAttribute(REORDER_LAYER_ATTR, '')

    // Hover + edge strips along right (add column) and bottom (add row).
    this.appendEdgeStrip('col', 'Add column')
    this.appendEdgeStrip('row', 'Add row')

    // Edge fades: only while the table runs past that edge, so a cut column explains itself.
    scroll.addEventListener('scroll', this.syncFade, { passive: true })
    this.resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.syncFade())
    this.resizeObserver?.observe(scroll)
    this.resizeObserver?.observe(this.table)
    this.syncFade()
    // A cell is a record, not prose: no squiggles at rest, spellcheck only in the cell being edited.
    this.detachSpellcheck = attachCellSpellcheck(this.dom)
  }

  private appendEdgeStrip(axis: 'row' | 'col', label: string): void {
    const button = el('button', `native-table__edge-add native-table__edge-add--${axis}`, this.dom)
    button.type = 'button'
    button.contentEditable = 'false'
    button.setAttribute(TABLE_EDGE_ADD_ATTR, axis)
    button.setAttribute('aria-label', label)
    button.title = label
    button.textContent = '+'
    button.addEventListener('mousedown', (event) => {
      event.preventDefault()
      event.stopPropagation()
    })
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.appendAtEdge(axis)
    })
  }

  private appendAtEdge(axis: 'row' | 'col'): void {
    const view = this.view
    const pos = this.getPos?.()
    if (!view || !view.editable || typeof pos !== 'number') return
    const tableNode = view.state.doc.nodeAt(pos)
    if (!tableNode || tableNode.type.spec.tableRole !== 'table') return
    const map = TableMap.get(tableNode)
    if (map.width === 0 || map.height === 0) return
    const lastOffset = map.map[map.map.length - 1]
    if (lastOffset === undefined) return
    const cellPos = pos + 1 + lastOffset + 1
    const selectedState = view.state.apply(
      view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(cellPos))),
    )
    const command = axis === 'row' ? addRowAfter : addColumnAfter
    command(selectedState, (tr) => {
      view.dispatch(tr)
    })
    view.focus()
  }

  private applyTableLayout(node: PMNode): void {
    updateColumns(node, this.colgroup, this.table, this.cellMinWidth)
    if (node.attrs.fitWidth) {
      this.dom.dataset.fitWidth = 'true'
      this.table.style.minWidth = '100%'
    } else {
      delete this.dom.dataset.fitWidth
      this.table.style.minWidth = tableFloor(node)
    }
  }

  private readonly syncFade = (): void => {
    const state = scrollFadeState(this.scroll.scrollLeft, this.scroll.scrollWidth, this.scroll.clientWidth)
    this.dom.classList.toggle('is-more-left', state.left)
    this.dom.classList.toggle('is-more-right', state.right)
  }

  destroy(): void {
    this.scroll.removeEventListener('scroll', this.syncFade)
    this.resizeObserver?.disconnect()
    this.detachSpellcheck()
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false
    this.node = node
    // Tiptap's updateColumns never clears a <col>'s inline width once a column loses its colwidth (e.g. undoing
    // a resize), so reset them; it re-applies every stored width.
    for (const col of this.colgroup.querySelectorAll('col')) col.style.width = ''
    this.applyTableLayout(node)
    this.syncFade()
    return true
  }

  /** Same classes ProseMirror's default uses, so the editor's one selection ring applies to tables too. */
  selectNode(): void {
    this.dom.classList.add('ProseMirror-selectednode', 'is-selected')
  }

  deselectNode(): void {
    this.dom.classList.remove('ProseMirror-selectednode', 'is-selected')
  }

  /** The editor ignores events on the toolbar slot and edge add strips. */
  stopEvent(event: Event): boolean {
    const target = event.target
    return (
      target instanceof Element &&
      !this.contentDOM.contains(target) &&
      (target.closest(`[${TABLE_TOOLBAR_SLOT}]`) !== null || target.closest(`[${TABLE_EDGE_ADD_ATTR}]`) !== null)
    )
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === 'selection') return false
    return !this.contentDOM.contains(mutation.target)
  }
}
