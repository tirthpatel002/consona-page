import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Every cell type ends in an ellipsis at its column edge rather than a cut letter. The narrow-column fixture
 * (a table view whose columns declare 90px, with a long URL, an email, a date range and a place in the first
 * row) is what showed the two that did not: the link cell sized itself to the URL and was clipped by the cell,
 * and the date range ran under the next column with no ellipsis at all.
 */
const db = readFileSync(new URL('./database.css', import.meta.url), 'utf8')

const ruleFor = (selector: string): string => {
  const start = db.indexOf(`${selector} {`)
  expect(start).toBeGreaterThan(-1)
  return db.slice(start, db.indexOf('}', start))
}

describe('a narrow column ends every value in an ellipsis', () => {
  it('the link cell caps at its column and the anchor inside it ellipsizes', () => {
    expect(ruleFor('.page-db__linkcell')).toContain('max-width: 100%')
    const anchor = ruleFor('.page-db__linkcell a')
    expect(anchor).toContain('min-width: 0')
    expect(anchor).toContain('text-overflow: ellipsis')
    expect(anchor).toContain('overflow: hidden')
  })

  it('a date range shrinks inside its column and ellipsizes', () => {
    expect(ruleFor('.page-db__date')).toContain('overflow: hidden')
    const input = ruleFor('.page-db__date input')
    expect(input).toContain('min-width: 0')
    expect(input).toContain('text-overflow: ellipsis')
  })

  it('the person and chip labels, the plain text input and the place field keep their ellipsis', () => {
    expect(ruleFor('.page-db__person .page-db__chip-text')).toContain('text-overflow: ellipsis')
    expect(ruleFor('.page-db__chip-text')).toContain('text-overflow: ellipsis')
    expect(ruleFor('.page-db__place .page-db__input')).toContain('min-width: 0')
  })
})
