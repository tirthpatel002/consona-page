// This test is deliberately outside the normal suite (see rollout/README.md): it asserts that an OLDER reader
// refuses a NEWER stored format, so it can only pass against a checkout of an older build, never against this
// branch. `npm run check:rollout` copies it into a worktree of the given ref and runs it there.
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import {
  createIndexedDbStore,
  createLocalStorageStore,
  migrateStoredPage,
  UnsupportedFormatError,
} from '../src/editor/core'

const fixture = {
  type: 'doc',
  content: [
    { type: 'pageTitle', content: [{ type: 'text', text: 'Q1 plan' }] },
    {
      type: 'toggleBlock',
      attrs: { props: { open: true, level: null, title: 'Details' } },
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'inside the container' }] },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a child block' }] }] },
          ],
        },
      ],
    },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'cell' }] }] }],
        },
      ],
    },
    { type: 'media', attrs: { kind: 'image', src: 'https://example.test/a.png' } },
  ],
}

const raw = { id: 'p', doc: fixture, format: 3, revision: 1, updatedAt: 1 }

describe('the format-2 reader meeting a format-3 document', () => {
  it('refuses the whole record rather than reading part of it', () => {
    expect(() => migrateStoredPage(raw)).toThrow(UnsupportedFormatError)
    try {
      migrateStoredPage(raw)
    } catch (error) {
      const failure = error as UnsupportedFormatError
      expect(failure.found).toBe(3)
      expect(failure.message).toMatch(/newer version/)
    }
  })

  it('localStorage reader: refuses and leaves the record untouched', async () => {
    localStorage.setItem('page:doc:p', JSON.stringify(fixture))
    localStorage.setItem('page:doc-rev:p', '1')
    localStorage.setItem('page:doc-format:p', '3')
    const store = createLocalStorageStore()
    await expect(store.get('p')).rejects.toThrow(UnsupportedFormatError)
    // Nothing was rewritten: the document, its revision and its format are the bytes that were there.
    expect(JSON.parse(localStorage.getItem('page:doc:p') ?? '{}')).toEqual(fixture)
    expect(localStorage.getItem('page:doc-format:p')).toBe('3')
    expect(Number(localStorage.getItem('page:doc-format:p'))).toBe(3)
    expect(localStorage.getItem('page:doc-rev:p')).toBe('1')
    const after = JSON.parse(localStorage.getItem('page:doc:p') ?? '{}') as typeof fixture
    expect(after.content.map((node: { type: string }) => node.type)).toEqual([
      'pageTitle',
      'toggleBlock',
      'table',
      'media',
    ])
    const container = after.content[1] as { content: { type: string }[] }
    expect(container.content.map((node) => node.type)).toEqual(['paragraph', 'bulletList'])
    expect(JSON.stringify(after)).toBe(JSON.stringify(fixture))
  })
})

describe('the format-2 IndexedDB reader meeting a format-3 record', () => {
  it('refuses the record and leaves it exactly as it was', async () => {
    const name = 'rollout-v3'
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open(name, 1)
      open.onupgradeneeded = () => open.result.createObjectStore('pages', { keyPath: 'id' })
      open.onsuccess = () => {
        const tx = open.result.transaction('pages', 'readwrite')
        tx.objectStore('pages').put(raw)
        tx.oncomplete = () => {
          open.result.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error ?? new Error('seed'))
      }
    })
    const store = createIndexedDbStore({ name })
    await expect(store.get('p')).rejects.toThrow(UnsupportedFormatError)
    // The record is still listed, so the older reader knows the page exists and refuses it rather than
    // treating it as a page that was never saved.
    expect((await store.list()).map((entry) => entry.id)).toEqual(['p'])
  })
})
