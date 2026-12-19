import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * A 500-character unbroken string used to set the block's min-content width, so the document scrolled sideways at
 * phone width. The rule that stops it lives with the editor's own text containers, not only in the database sheet.
 */
const css = readFileSync(new URL('./editor.css', import.meta.url), 'utf8')

describe('a very long word', () => {
  it('wraps in the editor body instead of widening the page', () => {
    const start = css.indexOf('.tiptap :is(p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, td, th)')
    expect(start).toBeGreaterThan(-1)
    const rule = css.slice(start, css.indexOf('}', start))
    expect(rule).toContain('overflow-wrap: anywhere')
  })
})
