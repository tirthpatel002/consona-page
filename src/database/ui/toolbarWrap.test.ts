import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * At phone width the view bar wraps: six tools, the tools menu and New do not fit one row. The density pass
 * gave the bar a fixed 26px height, so the wrapped row hung outside the bar's own box and the New button
 * landed on the table's header row (measured: button 157..181, header 159..198). The bar has to be free to
 * grow to the rows it wrapped into.
 */
const db = readFileSync(new URL('./database.css', import.meta.url), 'utf8')
// The last phone block is the one that carries the view-bar rules.
const phone = db.slice(db.lastIndexOf('@media (max-width: 480px)'))

const ruleFor = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`)
  expect(start).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('}', start))
}

describe('the view bar at phone width', () => {
  it('grows to the rows it wraps into instead of keeping the fixed height', () => {
    const bar = ruleFor(phone, '.page-db__toolbar')
    expect(bar).toContain('flex-wrap: wrap')
    expect(bar).toContain('height: auto')
    expect(bar).toContain('min-height: var(--page-toolbar-height)')
  })

  it('does the same inside a dashboard card', () => {
    const bar = ruleFor(phone, '.page-db__dash-body .page-db__toolbar')
    expect(bar).toContain('height: auto')
  })
})
