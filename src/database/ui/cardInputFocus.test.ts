import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./database.css', import.meta.url), 'utf8')

/** The block for one selector, so a rule can be checked where it is written. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  expect(start).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('}', start))
}

describe('focus inside the floating cards', () => {
  it('gives the select card search box the same focus treatment as the other inputs', () => {
    // The rule is written for both states, so read it from the second selector.
    const focused = block('.page-db__tagpop-search:focus-visible')
    expect(focused).toContain('outline: none')
    expect(focused).toContain('rgba(35, 131, 226, 0.5)')
    // And the browser's black ring is gone, not merely painted over.
    expect(css).not.toMatch(/\.page-db__tagpop-search[^{]*\{[^}]*outline:\s*2px solid/)
  })
})
