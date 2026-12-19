import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The example page is the thing a reader is shown, so its views have to fit the block they sit in. A table
 * wider than the block runs past the edge and its last column is sliced, with no scrollbar to say so.
 */
const data = JSON.parse(readFileSync(new URL('./data.json', import.meta.url), 'utf8')) as {
  databaseSchema: {
    views: {
      id: string
      name: string
      layout: string
      filter: unknown
      columns: { property: string; width: number; visible?: boolean }[]
    }[]
  }
}

/** The block's inner width at the frame the page is reviewed at (sidebar open, 1280 wide), less the row-menu column. */
const FIT = 748 - 32

describe('example views fit the block', () => {
  for (const view of data.databaseSchema.views) {
    const shown = view.columns.filter((c) => c.visible !== false)
    if (view.layout !== 'table' || shown.length === 0) continue
    it(`${view.name} columns fit`, () => {
      const total = shown.reduce((sum, c) => sum + c.width, 0)
      expect(total).toBeLessThanOrEqual(FIT)
    })
  }

  it('the cell gallery gives the title room to be read', () => {
    const cells = data.databaseSchema.views.find((v) => v.id === 'v_cells')
    const title = cells?.columns.find((c) => c.property === 'title')
    expect(title?.width).toBeGreaterThanOrEqual(200)
  })

  it('the approve queue filters to the rows still waiting', () => {
    const queue = data.databaseSchema.views.find((v) => v.id === 'v_buttons')
    expect(queue?.filter).not.toBeNull()
    expect(JSON.stringify(queue?.filter)).toContain('"property":"approved"')
  })
})
