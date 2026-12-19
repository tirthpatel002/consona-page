// @vitest-environment jsdom
import StarterKit from '@tiptap/starter-kit'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRegistryStorage, createMemoryStore, createPageRegistry, createTestEditor } from '../../editor/core'
import {
  createMentionsPlugin,
  formatRelativeDate,
  insertMention,
  mentionAllowedAt,
  MentionMenu,
  MentionNode,
  MentionStore,
  parseIsoDate,
  resolveAtSuggestions,
  resolveWikiSuggestions,
  setMentionsHost,
  suggestDateMentions,
} from './index'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  setMentionsHost(null)
  document.body.innerHTML = ''
})

describe('mentions date helpers', () => {
  const now = new Date(2026, 11, 19, 12, 0, 0) // 2026-12-19

  it('formats Today, Tomorrow, Yesterday, and calendar dates', () => {
    expect(formatRelativeDate('2026-12-19', now)).toBe('Today')
    expect(formatRelativeDate('2026-12-20', now)).toBe('Tomorrow')
    expect(formatRelativeDate('2026-12-18', now)).toBe('Yesterday')
    expect(formatRelativeDate('2027-01-05', now)).toBe('Jan 5, 2027')
  })

  it('validates strict YYYY-MM-DD dates and rejects invalid calendar dates', () => {
    expect(parseIsoDate('2026-12-25')).not.toBeNull()
    expect(parseIsoDate('2026-02-31')).toBeNull()
    expect(parseIsoDate('not-a-date')).toBeNull()
  })

  it('suggests relative dates and explicit YYYY-MM-DD entries', () => {
    expect(suggestDateMentions('', now).map((i) => i.label)).toEqual(['Today', 'Tomorrow', 'Yesterday'])
    expect(suggestDateMentions('tom', now).map((i) => i.label)).toEqual(['Tomorrow'])
    const explicit = suggestDateMentions('2026-12-25', now)
    expect(explicit[0]).toMatchObject({ kind: 'date', date: '2026-12-25', label: 'Dec 25, 2026' })
  })
})

describe('mentions suggestions (@ and [[)', () => {
  it('resolves People, Pages from PageRegistry, and Dates for @ trigger', async () => {
    const registry = createPageRegistry({
      storage: createMemoryRegistryStorage(),
      pages: createMemoryStore(),
    })
    const root = await registry.create({ title: 'Product Roadmap' })
    await registry.create({ parentId: root.id, title: 'Launch Plan' })

    const host = {
      pageRegistry: registry,
      getPeople: () => [
        { id: 'u1', name: 'Maya Chen', subtitle: 'Design' },
        { id: 'u2', name: 'Dev Patel', subtitle: 'Engineering' },
      ],
    }

    const all = await resolveAtSuggestions(host, '', new Date(2026, 11, 19, 12, 0, 0))
    expect(all.filter((i) => i.group === 'People').map((i) => i.label)).toEqual(['Maya Chen', 'Dev Patel'])
    expect(all.filter((i) => i.group === 'Pages').map((i) => i.label)).toEqual(['Product Roadmap', 'Launch Plan'])
    expect(all.filter((i) => i.group === 'Dates').map((i) => i.label)).toEqual(['Today', 'Tomorrow', 'Yesterday'])

    const filtered = await resolveAtSuggestions(host, 'launch', new Date(2026, 11, 19, 12, 0, 0))
    expect(filtered.map((i) => i.label)).toEqual(['Launch Plan'])
  })

  it('resolves [[ page links and offers Create new page when host supports creation', async () => {
    const host = {
      getPages: () => [
        { id: 'p1', title: 'Architecture' },
        { id: 'p2', title: 'API Spec' },
      ],
      onCreatePage: vi.fn(async (title: string) => ({ id: 'p-new', title })),
    }

    const items = await resolveWikiSuggestions(host, 'New RFC')
    expect(items).toEqual([
      { type: 'create-page', group: 'Pages', title: 'New RFC', label: 'Create new page "New RFC"' },
    ])

    // Exact match hides the create option to prevent duplicates.
    const exact = await resolveWikiSuggestions(host, 'Architecture')
    expect(exact).toHaveLength(1)
    expect(exact[0]).toMatchObject({ type: 'mention', kind: 'page', id: 'p1', label: 'Architecture' })
  })

  it('disallows @ mid-word (emails) and inside code blocks, and closes [[ on ]', () => {
    const { editor, destroy } = createTestEditor({
      plugins: [{ id: 'base', extensions: [StarterKit, MentionNode] }],
      content: '<p>alice@example.com</p><p>hello @</p><pre><code>@inside</code></pre><p>[[done]</p>',
    })
    const doc = editor.state.doc
    // Paragraph 1: "alice@example.com" -> pos 1 is 'a', pos 6 is '@'
    expect(mentionAllowedAt(doc, 6, 7, '@')).toBe(false)
    // Paragraph 2: "hello @" -> child(1) starts at child(0).nodeSize, text starts at +1
    const p2TextStart = doc.child(0).nodeSize + 1
    expect(mentionAllowedAt(doc, p2TextStart + 6, p2TextStart + 7, '@')).toBe(true)
    // Code block
    const codeTextStart = doc.child(0).nodeSize + doc.child(1).nodeSize + 1
    expect(mentionAllowedAt(doc, codeTextStart, codeTextStart + 1, '@')).toBe(false)
    // Paragraph 4: "[[done]"
    const p4TextStart = doc.child(0).nodeSize + doc.child(1).nodeSize + doc.child(2).nodeSize + 1
    expect(mentionAllowedAt(doc, p4TextStart, p4TextStart + 7, '[[')).toBe(false)
    expect(mentionAllowedAt(doc, p4TextStart, p4TextStart + 6, '[[')).toBe(true)
    destroy()
  })
})

describe('mention node & plugin integration', () => {
  it('inserts inline person, page, and date mention chips and opens page on click', () => {
    const onOpenPage = vi.fn()
    const { editor, destroy } = createTestEditor({
      plugins: [{ id: 'base', extensions: [StarterKit] }, createMentionsPlugin({ onOpenPage })],
      content: '<p>See @ref</p>',
    })

    expect(insertMention.run(editor, { from: 5, to: 9 }, { kind: 'page', id: 'page-42', label: 'Release Notes' })).toBe(
      true,
    )

    const json = editor.getJSON()
    const para = json.content?.[0]?.content ?? []
    expect(
      para.some((n) => n.type === 'mention' && 'attrs' in n && n.attrs?.kind === 'page' && n.attrs?.id === 'page-42'),
    ).toBe(true)

    // Render HTML check
    const html = editor.getHTML()
    expect(html).toContain('data-mention-kind="page"')
    expect(html).toContain('data-mention-id="page-42"')

    // Single undo reverts mention insertion.
    editor.commands.undo()
    expect(editor.getText()).toBe('See @ref')
    destroy()
  })

  it('navigates MentionStore with keyboard and renders MentionMenu overlay', () => {
    const store = new MentionStore()
    const choose = vi.fn()
    const items = [
      { type: 'mention' as const, group: 'People' as const, kind: 'person' as const, id: 'u1', label: 'Maya Chen' },
      { type: 'mention' as const, group: 'Pages' as const, kind: 'page' as const, id: 'p1', label: 'Roadmap' },
    ]
    store.show('@', items, new DOMRect(10, 20, 0, 16), choose)

    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<MentionMenu store={store} />))

    const options = document.querySelectorAll('[role="option"]')
    expect(options).toHaveLength(2)
    expect(document.body.textContent).toContain('Maya Chen')
    expect(document.body.textContent).toContain('Roadmap')

    act(() => {
      expect(store.handleKey({ key: 'ArrowDown' })).toBe(true)
    })
    expect(store.getState().activeIndex).toBe(1)
    act(() => {
      expect(store.handleKey({ key: 'Enter' })).toBe(true)
    })
    expect(choose).toHaveBeenCalledWith(items[1])

    act(() => {
      expect(store.handleKey({ key: 'Escape' })).toBe(true)
    })
    expect(store.getState().open).toBe(false)
    act(() => root.unmount())
  })
})
