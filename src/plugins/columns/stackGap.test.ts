// Stacked columns are one column of sections. The gap and the vertical padding the columns carry side by side
// have nothing to separate once they sit one above the other, so the phone layout must drop both. This reads the
// stylesheet itself: a stacked layout that keeps the desktop gutter shows up as an empty band between columns,
// which a component test cannot see because nothing in the DOM says how much space is between two elements.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./columns.css', import.meta.url), 'utf8')

/** The declarations of one rule, matched on a selector that contains every fragment given. */
function declarations(fragments: string[]): string[] {
  const found: string[] = []
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim()
    if (!fragments.every((f) => selector.includes(f))) continue
    found.push(match[2].replace(/\/\*[\s\S]*?\*\//g, ''))
  }
  return found
}

/** The declarations inside the phone breakpoint only. */
function phoneDeclarations(fragments: string[]): string[] {
  const start = css.indexOf("@media (max-width: 640px)")
  expect(start).toBeGreaterThan(-1)
  let depth = 0
  let end = start
  for (let i = css.indexOf('{', start); i < css.length; i += 1) {
    if (css[i] === '{') depth += 1
    if (css[i] === '}') {
      depth -= 1
      if (depth === 0) {
        end = i
        break
      }
    }
  }
  const phone = css.slice(start, end)
  const found: string[] = []
  for (const match of phone.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim()
    if (!fragments.every((f) => selector.includes(f))) continue
    found.push(match[2].replace(/\/\*[\s\S]*?\*\//g, ''))
  }
  return found
}

describe('stacked columns', () => {
  it('drops the side-by-side gutter once the columns stack', () => {
    const stacked = phoneDeclarations(["data-layout='columns']"])
    const gap = stacked.filter((d) => /row-gap:\s*0(?![.\d])/.test(d))
    expect(gap.length).toBeGreaterThan(0)
  })

  it('drops the vertical padding the columns only needed beside a neighbour', () => {
    const padded = phoneDeclarations(["data-layout='columns'] > .page-column"])
    expect(padded.some((d) => /padding-top:\s*0(?![.\d])/.test(d))).toBe(true)
    expect(padded.some((d) => /padding-bottom:\s*0(?![.\d])/.test(d))).toBe(true)
  })

  it('keeps a row gap between boxed grid cells, which draw their own border', () => {
    const grid = phoneDeclarations(["data-layout='grid']"])
    expect(grid.some((d) => /row-gap:\s*(?!0(?![.\d]))/.test(d))).toBe(true)
  })
})
