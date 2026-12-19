// @vitest-environment jsdom
// A bookmark card carries a title and an address of its own. An empty caption line under it is a placeholder
// for something the block does not have, so it must not be there - and the other media kinds must keep theirs.
import { describe, expect, it } from 'vitest'
import { createTestEditor } from '../../editor/core'
import { textPlugin } from '../text'
import { mediaPlugin } from './index'

const html = (doc: unknown) => {
  const { editor, destroy } = createTestEditor({ plugins: [textPlugin(), mediaPlugin], content: '<p>x</p>' })
  editor.commands.setContent(doc as never)
  const out = editor.getHTML()
  destroy()
  return out
}

const media = (kind: string, src: string) => ({
  type: 'doc',
  content: [{ type: 'media', attrs: { kind, src }, content: [] }],
})

describe('a bookmark card', () => {
  it('draws no caption line', () => {
    expect(html(media('bookmark', 'https://example.com/page'))).not.toContain('figcaption')
  })

  it('draws the host letter in the icon box when no favicon resolves', () => {
    const out = html(media('bookmark', 'https://status.example.com/vendor'))
    expect(out).toMatch(/page-media__bookmark-icon--none[^>]*>S</)
  })

  it('leaves the caption on an image', () => {
    expect(html(media('image', 'https://example.com/a.png'))).toContain('figcaption')
  })
})
