import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * A comment thread was selected by pressing it, and a keyboard had no way in: the thread is an article with an
 * onClick and nothing focusable of its own. Focusing anything inside it now selects it, which is also how its
 * controls are reached. Held here as a source check; the example page has no comment threads, so this one was
 * not measured in a browser.
 */
const source = readFileSync(new URL('./CommentsPanel.tsx', import.meta.url), 'utf8')

describe('selecting a comment thread', () => {
  it('selects the thread when anything inside it takes focus', () => {
    const start = source.indexOf('className={`page-comments__thread')
    expect(start).toBeGreaterThan(-1)
    const block = source.slice(start, source.indexOf('>', start))
    expect(block).toContain('onFocus={() => onSelect()}')
  })
})
