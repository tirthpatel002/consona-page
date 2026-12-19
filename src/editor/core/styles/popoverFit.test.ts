import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Every menu and picker is a `.page-popover`. One of them (the database's Properties panel) is 426px wide,
 * which at a 390px phone left 44px of the panel off the right edge of the screen. The shell caps itself.
 */
const css = readFileSync(new URL('./editor.css', import.meta.url), 'utf8')

describe('popover shell', () => {
  it('never grows past the viewport', () => {
    const start = css.indexOf('.page-popover {')
    const shell = css.slice(start, css.indexOf('}', start))
    expect(shell).toContain('max-width: calc(100vw - 16px)')
  })
})

describe('gutter focus', () => {
  it('uses a designed ring, not the UA outline', () => {
    const start = css.indexOf('.page-gutter button:focus-visible')
    expect(start).toBeGreaterThan(-1)
    const rule = css.slice(start, css.indexOf('}', start))
    expect(rule).toContain('outline: 2px solid currentColor')
    expect(rule).toContain('outline-offset: 2px')
  })

  it('caps a panel to the viewport height as well as its width', () => {
    const start = css.indexOf('.page-popover {')
    const shell = css.slice(start, css.indexOf('}', start))
    expect(shell).toContain('max-height: calc(100vh - 16px)')
  })
})
