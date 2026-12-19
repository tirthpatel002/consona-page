import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Icons must not come from the viewer's system fonts. A machine without an emoji font drew an empty box where
 * a row icon goes, so the app ships the font and names it in the text stack.
 */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

describe('emoji font', () => {
  it('ships the font file', () => {
    expect(existsSync(new URL('../../../public/fonts/noto-emoji.woff2', import.meta.url))).toBe(true)
  })

  it('declares it and points at the shipped file', () => {
    const css = read('../../../app/app.css')
    expect(css).toContain("font-family: 'Page Emoji'")
    expect(css).toContain('/fonts/noto-emoji.woff2')
  })

  it('names it in the sans stack, after the system faces', () => {
    const tokens = read('../../editor/core/styles/tokens.css')
    const line = tokens.split('\n').find((l) => l.includes('--page-font-sans:'))
    expect(line).toBeDefined()
    if (!line) throw new Error('missing --page-font-sans')
    expect(line).toContain("'Page Emoji'")
    expect(line.indexOf("'Page Emoji'")).toBeGreaterThan(line.indexOf('sans-serif'))
  })
})

describe('cells truncate', () => {
  it('a text value too wide for its column ends in an ellipsis', () => {
    const css = read('database.css')
    const start = css.indexOf('.page-db__input:not(:focus)')
    expect(start).toBeGreaterThan(-1)
    expect(css.slice(start, css.indexOf('.page-db__input:focus {'))).toContain('text-overflow: ellipsis')
  })

  it('a person name is what gives way, not the cell', () => {
    const css = read('database.css')
    const start = css.indexOf('.page-db__chip.page-db__person {')
    expect(css.slice(start, start + 600)).toContain('min-width: 0')
  })
})

describe('phone database layout', () => {
  const css = read('database.css')

  it('keeps the add-column control out of a floating rail', () => {
    const start = css.indexOf('th.page-db__end {')
    expect(start).toBeGreaterThan(-1)
    expect(css.slice(start, start + 220)).toContain('position: static')
  })

  it('sizes a phone column so the block edge lands on a column boundary', () => {
    expect(css).toContain('width: calc(100vw - 32px - 150px - 2rem) !important')
  })

  it('puts every property under the title on a phone row instead of hiding all but the first', () => {
    // The block sits under the title and wraps, so the row keeps every value the desktop row shows.
    const phone = css.indexOf('@media (max-width: 600px)')
    const start = css.indexOf('.page-db__list-props {', phone)
    expect(start).toBeGreaterThan(phone)
    const block = css.slice(start, start + 260)
    expect(block).toContain('grid-area: 2 / 2 / 3 / 3')
    expect(block).toContain('flex-wrap: wrap')
    // The rule that dropped the rest of the row's properties is gone.
    expect(css).not.toContain('.page-db__list-prop:nth-of-type(n + 2)')
  })
})
