import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Comments carry prose with colons in it, so they are stripped before any rule is read.
const css = readFileSync(`${process.cwd()}/src/database/ui/database.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** The declarations of the first rule for a selector, as a name to value map. */
function rule(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start, `no rule for ${selector}`).toBeGreaterThan(-1)
  const body = css.slice(start + selector.length + 2, css.indexOf('}', start))
  const out: Record<string, string> = {}
  for (const line of body.split(';')) {
    const at = line.indexOf(':')
    if (at === -1) continue
    out[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return out
}

describe('the chip, to the spec', () => {
  it('is one 20px pill recipe: 2/8 padding, 6px radius, 12/16 at 500', () => {
    const chip = rule('.page-db__chip')
    expect(chip.height).toBe('20px')
    expect(chip.padding).toBe('2px 8px')
    expect(chip['border-radius']).toBe('6px')
    expect(chip['font-size']).toBe('12px')
    expect(chip['font-weight']).toBe('500')
    expect(chip['line-height']).toBe('16px')
    expect(chip.display).toBe('inline-flex')
    expect(chip['align-items']).toBe('center')
    expect(chip['white-space']).toBe('nowrap')
    expect(chip.overflow).toBe('hidden')
    expect(chip['text-overflow']).toBe('ellipsis')
    expect(chip['max-width']).toBe('100%')
    expect(chip['vertical-align']).toBe('middle')
  })

  it('sits in a row that wraps with 4px between lines and 6px between chips', () => {
    for (const selector of ['.page-db__chips', '.page-db__relation']) {
      const row = rule(selector)
      expect(row.display).toBe('flex')
      expect(row['flex-wrap']).toBe('wrap')
      expect(row.gap).toBe('4px 6px')
    }
  })

  it('fills and inks every option colour from its token, in both themes', () => {
    // The palette lives in tokens so a theme can swap it; the chip rules only name the token.
    const names = ['default', 'gray', 'blue', 'green', 'yellow', 'purple', 'red', 'orange', 'brown', 'pink']
    const tokens = readFileSync(`${process.cwd()}/src/editor/core/styles/tokens.css`, 'utf8')
    const darkStart = tokens.indexOf(":root[data-theme='dark']")
    expect(darkStart, 'no dark token block').toBeGreaterThan(-1)
    const light = tokens.slice(0, darkStart)
    const dark = tokens.slice(darkStart)
    for (const name of names) {
      const start = css.indexOf(`.page-db__chip--${name},`)
      expect(start, `no colour rule for ${name}`).toBeGreaterThan(-1)
      const body = css.slice(start, css.indexOf('}', start))
      expect(body, `${name} fill`).toContain(`--chip: var(--page-chip-${name});`)
      expect(body, `${name} ink`).toContain(`--chip-ink: var(--page-chip-${name}-fg);`)
      expect(light, `${name} light fill`).toContain(`--page-chip-${name}:`)
      expect(light, `${name} light ink`).toContain(`--page-chip-${name}-fg:`)
      expect(dark, `${name} dark fill`).toContain(`--page-chip-${name}:`)
      expect(dark, `${name} dark ink`).toContain(`--page-chip-${name}-fg:`)
    }
  })

  it('offers the add control as a 20px square that only appears on hover or focus', () => {
    const add = rule('.page-db__sel--chip')
    expect(add.width).toBe('20px')
    expect(add.height).toBe('20px')
    expect(add['border-radius']).toBe('3px')
    expect(add.background).toBe('transparent')
    expect(add.border).toBe('0')
    expect(add.color).toBe('var(--page-muted-fg)')
    // Hidden by opacity, never by visibility: a hover-only control still has to be
    // reachable with the keyboard, and visibility:hidden removes it from the tab order.
    expect(add.opacity).toBe('0')
    expect(add['pointer-events']).toBe('none')
    expect(add.visibility).toBeUndefined()
    expect(css).toContain('.page-db__td:hover .page-db__sel--chip')
    expect(css).toContain('.page-db__td:focus-within .page-db__sel--chip')
    expect(rule('.page-db__sel--chip:hover').background).toBe('var(--page-muted)')
    // The focus ring is its own rule, so it is read from the source rather than the group above.
    expect(css).toMatch(/\.page-db__sel--chip:focus-visible \{\s*outline: 2px solid/)
  })

  it('keeps one row rhythm, from the density tokens, for cells, header and group header', () => {
    const td = rule('.page-db__td')
    expect(td.padding).toBe('6px var(--page-cell-pad-x)')
    // The row height is set on the cell, so a 24px control inside it cannot stretch the row.
    expect(td.height).toBe('var(--page-row-height)')
    expect(rule('.page-db__th').height).toBe('var(--page-header-row-height)')
    // Header cells are full-bleed so the interactive header button owns the padding and every pixel of label room.
    expect(rule('.page-db__th').padding).toBe('0')
    const thBtn = rule('.page-db__th-btn')
    expect(thBtn.width).toBe('100%')
    expect(thBtn.height).toBe('100%')
    expect(thBtn.padding).toBe('0 var(--page-cell-pad-x)')
    // The group header rule is written for the row and its th together.
    const groupAt = css.indexOf('.page-db__group-head,')
    const group = css.slice(groupAt, css.indexOf('}', groupAt))
    expect(group).toContain('height: var(--page-row-height);')
    expect(group).toContain('padding: 0 var(--page-cell-pad-x);')
  })
})

describe('hovered rows stay opaque', () => {
  const css = readFileSync(new URL('./database.css', import.meta.url), 'utf8')
  it('the hover fill is layered over an opaque cell background', () => {
    const rule = css.match(/\.page-db__row:hover \.page-db__td,\s*\n\.page-db__row:hover \.page-db__gutter \{([^}]*)\}/)
    expect(rule, 'hover rule for table cells').not.toBeNull()
    const body = rule?.[1] ?? ''
    // color-mix over a transparent fill alone lets the columns scrolling under a
    // frozen cell show through the hovered row, so the base must stay opaque.
    expect(body).toMatch(/background-color:\s*var\(--page-bg\)/)
    expect(body).toMatch(/background-image:\s*linear-gradient/)
  })
})
