import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./card.css', import.meta.url), 'utf8')

describe('empty card', () => {
  // The empty state is a style on the card's own markup (a plain node with no view of its own),
  // so the guard is on the rule itself; the running app is where it is checked visually.
  it('styles a card whose only content is an empty paragraph', () => {
    expect(css).toMatch(/:has\(> p:only-child > br\.ProseMirror-trailingBreak:only-child\)/)
    expect(css).toContain('Empty card: type to fill it')
  })
})
