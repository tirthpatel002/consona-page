// @vitest-environment jsdom
import StarterKit from '@tiptap/starter-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTestEditor, setBlockColor } from '../../editor/core'
import { blockActionsPlugin, blockLinkHash, copyBlockLink, setBlockActionsHost } from './index'

afterEach(() => {
  setBlockActionsHost(null)
})

describe('blockActionsPlugin upgrades', () => {
  it('applies whole-block text and background colors with semantic CSS classes and resets to default', () => {
    const { editor, destroy } = createTestEditor({
      plugins: [{ id: 'base', extensions: [StarterKit] }, blockActionsPlugin],
      content: '<p>First block</p><p>Second block</p>',
    })

    const secondPos = editor.state.doc.child(0).nodeSize
    expect(setBlockColor.run(editor, [0, secondPos], 'text', 'blue')).toBe(true)
    expect(setBlockColor.run(editor, [0], 'background', 'yellow')).toBe(true)

    const html = editor.getHTML()
    expect(html).toContain('data-block-fg="blue"')
    expect(html).toContain('page-block-fg-blue')
    expect(html).toContain('data-block-bg="yellow"')
    expect(html).toContain('page-block-bg-yellow')
    expect(editor.state.doc.child(0).attrs.blockTextColor).toBe('blue')
    expect(editor.state.doc.child(0).attrs.blockBackgroundColor).toBe('yellow')
    expect(editor.state.doc.child(1).attrs.blockTextColor).toBe('blue')

    // Reset background to default
    expect(setBlockColor.run(editor, [0], 'background', null)).toBe(true)
    expect(editor.state.doc.child(0).attrs.blockBackgroundColor).toBeNull()

    // Undo restores yellow background
    editor.commands.undo()
    expect(editor.state.doc.child(0).attrs.blockBackgroundColor).toBe('yellow')
    destroy()
  })

  it('copies #block-<blockId> to clipboard and reports toast notification', async () => {
    const copied: string[] = []
    const notifications: string[] = []
    setBlockActionsHost({
      copyText: async (text) => {
        copied.push(text)
        return true
      },
      onNotify: (message) => notifications.push(message),
    })

    const hash = await copyBlockLink('b123456789')
    expect(hash).toBe(blockLinkHash('b123456789'))
    expect(copied).toEqual(['#block-b123456789'])
    expect(notifications).toEqual(['Link to block copied'])
  })

  it('turns a block into a child page via host callback and replaces it with a page embed', async () => {
    const notifications: string[] = []
    const turnIntoPage = vi.fn(async () => 'page-child-99')
    setBlockActionsHost({
      getCurrentPageId: () => 'page-parent',
      turnIntoPage,
      onNotify: (message) => notifications.push(message),
    })

    const { editor, destroy } = createTestEditor({
      plugins: [{ id: 'base', extensions: [StarterKit] }, blockActionsPlugin],
      content: '<p>Project Spec</p><p>Keep me</p>',
    })

    const action = blockActionsPlugin.blockActions?.find((a) => a.id === 'block:turn-into-page')
    expect(action).toBeDefined()
    const node = editor.state.doc.child(0)
    action?.run({
      pos: 0,
      node,
      nodeType: 'paragraph',
      blockType: 'paragraph',
      isEmbed: false,
      props: {},
      editor,
      openPanel: () => undefined,
    })

    await Promise.resolve()
    await Promise.resolve()

    expect(turnIntoPage).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Project Spec',
        parentPageId: 'page-parent',
      }),
    )
    expect(editor.state.doc.child(0).type.name).toBe('embedBlock')
    expect(editor.state.doc.child(0).attrs.blockType).toBe('page')
    expect(editor.state.doc.child(0).attrs.props).toEqual({ pageId: 'page-child-99' })
    expect(notifications).toContain('Turned into page "Project Spec"')
    destroy()
  })

  it('exposes keyboard shortcut labels and Color submenu actions', () => {
    const actions = blockActionsPlugin.blockActions ?? []
    expect(actions.find((a) => a.id === 'block:duplicate')?.shortcut).toBe('⌘D')
    expect(actions.find((a) => a.id === 'block:delete')?.shortcut).toBe('Del')
    expect(actions.some((a) => a.id === 'block:copy-link')).toBe(true)
    expect(actions.some((a) => a.id === 'block:fg-blue' && a.section === 'Color')).toBe(true)
    expect(actions.some((a) => a.id === 'block:bg-green' && a.section === 'Color')).toBe(true)
  })
})
