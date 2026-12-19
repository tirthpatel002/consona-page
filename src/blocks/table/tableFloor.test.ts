import type { Node as PMNode } from '@tiptap/pm/model'
import { describe, expect, it } from 'vitest'
import { tableFloor } from './NativeTableView'

function fakeTable(rows: number, cells: readonly { colspan?: number }[]): PMNode {
  const firstRow = {
    childCount: cells.length,
    forEach: (fn: (child: PMNode, offset: number, index: number) => void) => {
      cells.forEach((cell, i) => {
        fn({ attrs: { colspan: cell.colspan ?? 1 } } as unknown as PMNode, i, i)
      })
    },
  }
  return {
    childCount: rows,
    firstChild: rows > 0 ? firstRow : null,
  } as unknown as PMNode
}

describe('tableFloor', () => {
  it('bases minWidth on column count rather than row count', () => {
    const narrowTall = fakeTable(20, [{}, {}])
    const wideShort = fakeTable(2, [{}, {}, {}, {}, {}, {}])
    // 2 cols * 110 = 220 -> clamped to 256px (NOT 20 * 110 = 2200px)
    expect(tableFloor(narrowTall)).toBe('256px')
    // 6 cols * 110 = 660px (NOT 2 * 110 = 256px)
    expect(tableFloor(wideShort)).toBe('660px')
  })

  it('sums colspan across cells in the first row', () => {
    const merged = fakeTable(3, [{ colspan: 2 }, { colspan: 3 }])
    expect(tableFloor(merged)).toBe('550px')
  })
})
