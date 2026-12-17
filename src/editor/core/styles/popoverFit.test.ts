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
