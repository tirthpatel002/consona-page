// A trail on a phone has one shape that reads: one line, leading crumbs cut with an ellipsis, the last crumb
// whole. Nothing may wrap, because a wrapped trail starts a line with a separator.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(join(import.meta.dirname, 'breadcrumb.css'), 'utf8')

describe('the breadcrumb trail', () => {
  it('never wraps', () => {
    expect(css).toMatch(/\.page-breadcrumb ol \{[^}]*flex-wrap: nowrap/)
  })

  it('cuts leading crumbs with an ellipsis', () => {
    expect(css).toMatch(/li:not\(:last-child\)[^{]*\{[^}]*overflow: hidden/)
    expect(css).toMatch(/li:not\(:last-child\)[^{]*\{[^}]*text-overflow: ellipsis/)
  })

  it('keeps the last crumb whole', () => {
    expect(css).toMatch(/li:last-child \{[^}]*flex: 0 0 auto/)
    expect(css).toMatch(/li:last-child \{[^}]*white-space: nowrap/)
  })
})
