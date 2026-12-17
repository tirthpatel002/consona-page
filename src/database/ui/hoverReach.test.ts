import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * A control revealed only by its parent's :hover has no route on a keyboard, and one hidden with display:none or
 * visibility:hidden is not even in the tab order, so it can never reveal itself. Each of these controls is
 * revealed by hover alone in the hover branch; each needs a focus route as well.
 */
const db = readFileSync(new URL('./database.css', import.meta.url), 'utf8')
const app = readFileSync(new URL('../../../app/app.css', import.meta.url), 'utf8')

const ruleFor = (css: string, selector: string): string => {
  const start = css.indexOf(selector)
  expect(start).toBeGreaterThan(-1)
  return css.slice(start, css.indexOf('}', start))
}

describe('hover-only controls have a keyboard route', () => {
  it('the row action chips in a cell are reachable once the cell holds focus', () => {
    const rule = ruleFor(db, '.page-db__chip:hover .page-db__chip-x')
    expect(rule).toContain('.page-db__td:focus-within .page-db__chip-x')
  })

  it('the file remove control is reachable once the cell holds focus', () => {
    const rule = ruleFor(db, '.page-db__file-slot:hover .page-db__file-x')
    expect(rule).toContain('.page-db__td:focus-within .page-db__file-x')
  })

  it('the sidebar row actions are reachable once the row holds focus', () => {
    const rule = ruleFor(app, '.pages-row:hover .pages-actions')
    expect(rule).toContain('.pages-row:focus-within .pages-actions')
    expect(rule).toContain('display: inline-flex')
  })
})
