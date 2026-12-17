import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * At phone width the page's own side padding is narrower than the gutter, so the controls were translated
 * inside the block and landed on the text: a focused grip covered "hi" in "This". The document now insets its
 * content by a real gutter column and the controls pin to that column.
 */
const css = readFileSync(new URL('./editor.css', import.meta.url), 'utf8')
const source = readFileSync(new URL('../gutter/BlockGutter.tsx', import.meta.url), 'utf8')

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

/** The last `@media (max-width: 600px)` block: the reserved column has to win over the earlier phone rules. */
const phoneBlock = (): string => {
  const last = css.lastIndexOf('@media (max-width: 600px)')
  expect(last).toBeGreaterThan(-1)
  return mediaBlock.call(null, css.slice(last))
}

describe('phone gutter', () => {
  it('takes its horizontal position from the anchor, so a narrow-width rule can move it', () => {
    const start = css.indexOf('.page-gutter {')
    const rule = css.slice(start, css.indexOf('}', start))
    expect(rule).toContain('left: var(--page-gutter-x)')
    expect(source).toContain("'--page-gutter-x'")
  })

  it('reserves a column the controls fit in, and pins them to it', () => {
    const block = phoneBlock()
    const pad = /\.page-document\s*\{[^}]*padding-left:\s*(\d+)px/.exec(block)
    expect(pad).not.toBeNull()
    // Two touch controls (32px each) plus their gap: the column has to fit the whole gutter, not just the grip.
    expect(Number(pad?.[1])).toBeGreaterThan(46)
    expect(block).toContain('.page-gutter {')
    expect(block).toMatch(/\.page-gutter\s*\{\s*left:\s*2px;/)
  })

  it('keeps both controls: the column is sized for the whole gutter', () => {
    expect(phoneBlock()).not.toMatch(/\.page-gutter__plus\s*\{\s*display:\s*none;/)
  })
})
