// @vitest-environment jsdom
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it } from 'vitest'
import { createTestEditor } from '..'
import { hasPageTitle, normalizeDocTitles } from '../store/blockMigration'
import { pageTitlePlugin } from '.'

const make = (content: Parameters<typeof createTestEditor>[0]['content']) =>
  createTestEditor({ plugins: [{ id: 'text', extensions: [StarterKit] }, pageTitlePlugin], content })

const shape = (editor: ReturnType<typeof make>['editor']) =>
  [...editor.state.doc.content.content].map((n) => `${n.type.name}:${n.textContent}`)

describe('page title role', () => {
  it('a loaded page keeps a leading heading as a heading, with an empty title above it', () => {
    const normalized = normalizeDocTitles({
      type: 'doc',
      content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Section' }] }],
    })
    const { editor, destroy } = make(normalized as Parameters<typeof createTestEditor>[0]['content'])
    expect(shape(editor).slice(0, 2)).toEqual(['pageTitle:', 'heading:Section'])
    destroy()
  })

  it('keeps exactly one title: a second one is repaired to a heading-1 with its text', () => {
    const repaired = normalizeDocTitles({
      type: 'doc',
      content: [
        { type: 'pageTitle', content: [{ type: 'text', text: 'Page name' }] },
        { type: 'pageTitle', content: [{ type: 'text', text: 'Impostor' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'body' }] },
      ],
    })
    const { editor, destroy } = make(repaired as Parameters<typeof createTestEditor>[0]['content'])
    // The first three blocks are the document; the editor keeps a trailing empty block for the caret.
    expect(shape(editor).slice(0, 3)).toEqual(['pageTitle:Page name', 'heading:Impostor', 'paragraph:body'])
    destroy()
  })

  it('moves a title that is not first to the front instead of adding a second', () => {
    const repaired = normalizeDocTitles({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'body' }] },
        { type: 'pageTitle', content: [{ type: 'text', text: 'Name' }] },
      ],
    })
    expect(repaired.content).toEqual([
      { type: 'pageTitle', content: [{ type: 'text', text: 'Name' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'body' }] },
    ])
  })

  it('a heading typed at the top stays a heading, not a title', () => {
    const normalized = normalizeDocTitles({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }] })
    const { editor, destroy } = make(normalized as Parameters<typeof createTestEditor>[0]['content'])
    editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize + 2)
    editor.commands.insertContent('<h1>typed heading</h1>')
    const names = shape(editor)
    expect(names[0].startsWith('pageTitle:')).toBe(true)
    expect(names).toContain('heading:typed heading')
    destroy()
  })

  it('cannot be nested: a container holds blocks, and the title is not one', () => {
    const { editor, destroy } = make('<p>body</p>')
    const titleInContainer = editor.schema.nodes.pageTitle && editor.schema.nodes.sectionBlock
    // The title node exists and is not part of the block group, so no container can accept it.
    expect(editor.schema.nodes.pageTitle.spec.group ?? null).toBeNull()
    expect(titleInContainer === undefined || titleInContainer === null).toBe(true)
    destroy()
  })
})

describe('title migration', () => {
  it('gives a page whose first block is a heading-1 a new empty title, keeping the heading', () => {
    const doc = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Q1 plan' }] }] }
    const migrated = normalizeDocTitles(doc)
    expect(migrated.content).toEqual([
      { type: 'pageTitle' },
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Q1 plan' }] },
    ])
    expect(hasPageTitle(migrated)).toBe(true)
  })

  it('is idempotent', () => {
    const once = normalizeDocTitles({ type: 'doc', content: [{ type: 'paragraph' }] })
    expect(normalizeDocTitles(once)).toEqual(once)
  })

  it('leaves a document that already has one unchanged', () => {
    const doc = { type: 'doc', content: [{ type: 'pageTitle' }, { type: 'paragraph' }] }
    expect(normalizeDocTitles(doc)).toBe(doc)
  })
})
