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
    // Revealed by opacity, never by display: the controls keep their place and their tab stop either way.
    expect(rule).toContain('opacity: 1')
    expect(rule).not.toContain('display: none')
  })
})

describe('phone tap targets', () => {
  it('a calendar item keeps a tappable hit area around its packed dot', () => {
    const start = db.indexOf('.page-db__cal-grid.is-dense .page-db__cal-item {')
    expect(start).toBeGreaterThan(-1)
    const rule = db.slice(start, db.indexOf('}', start))
    // The dot itself is small so a day fits several of them...
    expect(rule).toContain('width: 0.5rem')
    expect(rule).toContain('height: 0.5rem')
    // ...and a transparent ring around it keeps the target a finger can hit.
    const ring = db.indexOf('.page-db__cal-grid.is-dense .page-db__cal-item::after {')
    expect(ring).toBeGreaterThan(start)
    expect(db.slice(ring, db.indexOf('}', ring))).toContain('inset: -0.5rem')
  })
})

describe('date panel grid', () => {
  it('lets its seven columns shrink below min-content, so the weekday row cannot overflow the panel', () => {
    const start = db.indexOf('.page-db__datepop-grid {')
    expect(start).toBeGreaterThan(-1)
    const rule = db.slice(start, db.indexOf('}', start))
    expect(rule).toContain('repeat(7, minmax(0, 1fr))')
  })
})

describe('database toolbar at phone width', () => {
  it('wraps instead of pushing New past the viewport', () => {
    const start = db.lastIndexOf('@media (max-width: 480px)')
    expect(start).toBeGreaterThan(-1)
    const block = db.slice(start, db.indexOf('\n}', start))
    expect(block).toContain('.page-db__toolbar {')
    expect(block).toContain('flex-wrap: wrap')
  })
})
