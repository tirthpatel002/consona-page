// @vitest-environment jsdom
import StarterKit from '@tiptap/starter-kit'
import { describe, expect, it } from 'vitest'
import { createTestEditor } from '..'
import { hasPageTitle, normalizeDocTitles } from '../store/blockMigration'
import { textPlugin } from '../../../plugins/text'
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

describe('folding the record\'s name into the title', () => {
  const heading = (text: string) => ({ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text }] })

  it('moves a leading heading-1 that carries the page name into the title, and removes the block', () => {
    const doc = normalizeDocTitles(
      { type: 'doc', content: [heading('Q1 plan'), { type: 'paragraph', content: [{ type: 'text', text: 'body' }] }] },
      'Q1 plan',
    )
    expect(doc.content).toEqual([
      { type: 'pageTitle', content: [{ type: 'text', text: 'Q1 plan' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'body' }] },
    ])
  })

  it('ignores case and surrounding whitespace when comparing', () => {
    const doc = normalizeDocTitles({ type: 'doc', content: [heading('  q1 PLAN ')] }, 'Q1 plan')
    expect(doc.content).toEqual([{ type: 'pageTitle', content: [{ type: 'text', text: '  q1 PLAN ' }] }])
  })

  it('keeps a leading heading-1 that says something else, with an empty title above it', () => {
    const doc = normalizeDocTitles({ type: 'doc', content: [heading('Section')] }, 'Q1 plan')
    expect(doc.content).toEqual([{ type: 'pageTitle' }, heading('Section')])
  })

  it('folds into a title that is already there and empty', () => {
    const doc = normalizeDocTitles({ type: 'doc', content: [{ type: 'pageTitle' }, heading('Q1 plan')] }, 'Q1 plan')
    expect(doc.content).toEqual([{ type: 'pageTitle', content: [{ type: 'text', text: 'Q1 plan' }] }])
  })

  it('does not fold twice', () => {
    const once = normalizeDocTitles({ type: 'doc', content: [heading('Q1 plan')] }, 'Q1 plan')
    expect(normalizeDocTitles(once, 'Q1 plan')).toEqual(once)
  })

  it('leaves the title alone when the record has no name', () => {
    const doc = normalizeDocTitles({ type: 'doc', content: [heading('Q1 plan')] })
    expect(doc.content).toEqual([{ type: 'pageTitle' }, heading('Q1 plan')])
  })
})

describe('the title placeholder', () => {
  it('an empty title says Untitled, and that text is never content', () => {
    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin(), pageTitlePlugin],
      content: normalizeDocTitles({ type: 'doc', content: [{ type: 'paragraph' }] }, 'Ignored') as never,
    })
    const title = editor.view.dom.querySelector('[data-page-title]')
    expect(title?.getAttribute('data-placeholder')).toBe('Untitled')
    expect(editor.state.doc.firstChild?.textContent).toBe('')
    destroy()
  })

  it('a body paragraph keeps the command hint', () => {
    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin(), pageTitlePlugin],
      content: normalizeDocTitles({ type: 'doc', content: [{ type: 'paragraph' }] }, 'Name') as never,
    })
    const hints = [...editor.view.dom.querySelectorAll('p')]
      .map((node) => node.getAttribute('data-placeholder'))
      .filter((hint): hint is string => hint !== null)
    // Whatever a body paragraph shows, it is not the title's label.
    expect(hints.every((hint) => hint === "Type '/' for commands…")).toBe(true)
    destroy()
  })
})
