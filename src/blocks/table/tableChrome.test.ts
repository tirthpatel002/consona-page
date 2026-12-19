import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Two things a table showed at rest that nobody asked for: a grey pill on every header cell (the column drag
 * handle, revealed by hovering anywhere over the table) and a pressed toolbar button whose label was the same
 * pale blue as its own background, so it read as disabled. Both are styling facts, checked here on the sheet.
 */
const css = readFileSync(new URL('./table.css', import.meta.url), 'utf8')

/** The whole `@media (...) { ... }` body, so an assertion cannot leak into the rules that follow it. */
const mediaBlock = (query: string): string => {
  const start = css.indexOf(query)
  if (start === -1) return ''
  const from = css.indexOf('{', start)
  let depth = 0
  for (let i = from; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1
    else if (css[i] === '}') {
      depth -= 1
      if (depth === 0) return css.slice(from, i + 1)
    }
  }
  return ''
}

const block = (selector: string): string => {
  const start = css.indexOf(`${selector} {`)
  if (start === -1) return ''
  const end = css.indexOf('}', start)
  return css.slice(start, end)
}

describe('table chrome at rest', () => {
  it('reveals a drag handle only for the column or row under the pointer', () => {
    expect(css).toContain('.native-table th:hover .native-table__reorder--column')
    expect(css).toContain('.native-table td:hover .native-table__reorder--row')
  })

  it('never reveals every handle at once', () => {
    expect(css).not.toContain('.native-table:hover .native-table__reorder')
    expect(css).not.toContain('.native-table:focus-within .native-table__reorder')
  })

  it('never forces the handles visible for any pointer type', () => {
    const touch = mediaBlock('@media (hover: none)')
    expect(touch).not.toBe('')
    expect(touch).not.toContain('opacity: 1')
    expect(touch).not.toContain('display: none')
  })

  it('keeps a pressed toolbar button readable', () => {
    const pressed = block('.page-block-toolbar button.is-active')
    expect(pressed).toContain('color: var(--page-fg)')
    expect(pressed).not.toContain('color: var(--page-selection)')
    const open = block('.page-block-menu > button.is-open')
    expect(open).toContain('color: var(--page-fg)')
    expect(open).not.toContain('color: var(--page-selection)')
  })
})

describe('table edge fades', () => {
  it('paints them above the cells and never as a click target', () => {
    const fade = block('.native-table::after')
    expect(fade).toContain('pointer-events: none')
    expect(fade).toContain('opacity: 0')
    expect(fade).toContain('z-index: 4')
  })

  it('shows each fade only from its own state class', () => {
    expect(css).toContain('.native-table.is-more-right::after')
    expect(css).toContain('.native-table.is-more-left::before')
  })
})
