// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDatabaseEngine, createMemoryDatabaseStore } from '../../database'
import { createTestEditor } from '../../editor/core'
import { textPlugin } from '../../plugins/text'
import { databasePlugin } from '../database'
import { tablePlugin } from '.'
import { headerColumnAction } from './tableActions'
import {
  extractTableDatabaseData,
  isSafeTableColor,
  registerTableConvertToDatabase,
  registerTableDatabaseHost,
} from './tableStyle'

function makeTableEditor(
  html = '<table><tr><th>Name</th><th>Score</th><th>Done</th><th>Link</th></tr><tr><td>Alpha</td><td>42</td><td>true</td><td>https://example.com</td></tr><tr><td>Beta</td><td>99</td><td>false</td><td>https://example.org</td></tr></table>',
  extraPlugins = [] as Parameters<typeof createTestEditor>[0]['plugins'],
) {
  return createTestEditor({
    plugins: [textPlugin(), tablePlugin, ...extraPlugins],
    content: html,
  })
}

afterEach(() => {
  registerTableConvertToDatabase(null)
  registerTableDatabaseHost(null)
})

describe('Native table Slice 3A enhancements', () => {
  it('toggles header column alongside header row', () => {
    const { editor, destroy } = makeTableEditor()
    editor.commands.setTextSelection(4)
    expect(headerColumnAction.isActive?.(editor)).toBe(false)

    headerColumnAction.run(editor)
    expect(headerColumnAction.isActive?.(editor)).toBe(true)
    const table = editor.state.doc.firstChild
    expect(table?.child(1).firstChild?.type.name).toBe('tableHeader')
    expect(table?.child(2).firstChild?.type.name).toBe('tableHeader')

    // Toggling again turns header column off cleanly.
    headerColumnAction.run(editor)
    expect(headerColumnAction.isActive?.(editor)).toBe(false)
    destroy()
  })

  it('applies cell, row, and column background & text colors and rejects unsafe CSS values', () => {
    expect(isSafeTableColor('#337ea9')).toBe(true)
    expect(isSafeTableColor('var(--page-tint-blue)')).toBe(true)
    expect(isSafeTableColor('red; background-image: url(javascript:alert(1))')).toBe(false)

    const { editor, destroy } = makeTableEditor()
    // Put cursor inside row 1, col 0 ("Alpha").
    const table = editor.state.doc.firstChild
    if (!table) throw new Error('table missing')
    const row1Pos = 1 + table.child(0).nodeSize + 2
    editor.commands.setTextSelection(row1Pos)

    // Cell color.
    expect(
      editor.commands.setTableCellColor('cell', { backgroundColor: 'var(--page-tint-blue)', textColor: '#337ea9' }),
    ).toBe(true)
    expect(editor.state.doc.firstChild?.child(1).child(0).attrs.backgroundColor).toBe('var(--page-tint-blue)')
    expect(editor.state.doc.firstChild?.child(1).child(0).attrs.textColor).toBe('#337ea9')
    expect(editor.state.doc.firstChild?.child(1).child(1).attrs.backgroundColor).toBeNull()

    // Row color tints every cell in row 1.
    expect(editor.commands.setTableCellColor('row', { backgroundColor: 'var(--page-tint-green)' })).toBe(true)
    for (let c = 0; c < 4; c += 1) {
      expect(editor.state.doc.firstChild?.child(1).child(c).attrs.backgroundColor).toBe('var(--page-tint-green)')
    }

    // Column color tints column 0 across every row.
    expect(editor.commands.setTableCellColor('column', { backgroundColor: 'var(--page-tint-yellow)' })).toBe(true)
    for (let r = 0; r < 3; r += 1) {
      expect(editor.state.doc.firstChild?.child(r).child(0).attrs.backgroundColor).toBe('var(--page-tint-yellow)')
    }

    // Unsafe color value is sanitized to null.
    editor.commands.setTableCellColor('cell', { backgroundColor: 'expression(alert(1))' })
    expect(editor.state.doc.firstChild?.child(1).child(0).attrs.backgroundColor).toBeNull()

    destroy()
  })

  it('distributes columns evenly and fits table to page width', () => {
    const { editor, destroy } = makeTableEditor()
    editor.commands.setTextSelection(4)

    expect(editor.commands.distributeTableColumns()).toBe(true)
    const distributed = editor.state.doc.firstChild
    const widths = new Set<number>()
    distributed?.forEach((row) => {
      row.forEach((cell) => {
        if (Array.isArray(cell.attrs.colwidth) && typeof cell.attrs.colwidth[0] === 'number') {
          widths.add(cell.attrs.colwidth[0])
        }
      })
    })
    expect(widths.size).toBe(1)

    expect(editor.commands.fitTableToWidth()).toBe(true)
    expect(editor.state.doc.firstChild?.attrs.fitWidth).toBe(true)
    expect(editor.state.doc.firstChild?.child(0).child(0).attrs.colwidth).toBeNull()
    expect(editor.view.dom.querySelector('.native-table[data-fit-width="true"]')).not.toBeNull()

    destroy()
  })

  it('adds a row via bottom hover + strip and a column via right hover + strip', () => {
    const { editor, destroy } = makeTableEditor()
    expect(editor.state.doc.firstChild?.childCount).toBe(3)
    expect(editor.state.doc.firstChild?.firstChild?.childCount).toBe(4)

    const addRowBtn = editor.view.dom.querySelector<HTMLButtonElement>('[data-table-edge-add="row"]')
    const addColBtn = editor.view.dom.querySelector<HTMLButtonElement>('[data-table-edge-add="col"]')
    expect(addRowBtn).not.toBeNull()
    expect(addColBtn).not.toBeNull()

    addRowBtn?.click()
    expect(editor.state.doc.firstChild?.childCount).toBe(4)

    addColBtn?.click()
    expect(editor.state.doc.firstChild?.firstChild?.childCount).toBe(5)

    destroy()
  })

  it('extracts structured database schema/rows and invokes registered Convert to database callback', () => {
    const { editor, destroy } = makeTableEditor()
    const table = editor.state.doc.firstChild
    if (!table) throw new Error('table missing')

    const extracted = extractTableDatabaseData(table)
    expect(extracted.columns).toEqual([
      { id: 'col_1', name: 'Name', type: 'title' },
      { id: 'col_2', name: 'Score', type: 'number' },
      { id: 'col_3', name: 'Done', type: 'checkbox' },
      { id: 'col_4', name: 'Link', type: 'url' },
    ])
    expect(extracted.rows).toEqual([
      { col_1: 'Alpha', col_2: 42, col_3: true, col_4: 'https://example.com' },
      { col_1: 'Beta', col_2: 99, col_3: false, col_4: 'https://example.org' },
    ])

    const handler = vi.fn()
    registerTableConvertToDatabase(handler)
    editor.commands.setTextSelection(4)
    expect(editor.commands.convertTableToDatabase()).toBe(true)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(handler.mock.calls[0]?.[0]).toEqual(extracted)

    destroy()
  })

  it('converts table directly into a live database embed block when DatabaseHost is registered', async () => {
    const store = createMemoryDatabaseStore()
    const engine = createDatabaseEngine({ store })
    registerTableDatabaseHost({ store, engine })

    const { editor, destroy } = makeTableEditor(undefined, [databasePlugin])
    editor.commands.setTextSelection(4)
    expect(editor.commands.convertTableToDatabase()).toBe(true)

    await new Promise<void>((r) => setTimeout(r, 40))

    expect(editor.state.doc.firstChild?.type.name).toBe('embedBlock')
    expect(editor.state.doc.firstChild?.attrs.blockType).toBe('database')
    const dbId = (editor.state.doc.firstChild?.attrs.props as { databaseId: string }).databaseId
    const db = await store.getDatabase(dbId)
    expect(db).not.toBeNull()
    const rows = await store.listRows(dbId)
    expect(rows).toHaveLength(2)

    destroy()
  })
})
