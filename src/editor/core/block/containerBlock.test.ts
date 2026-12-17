// @vitest-environment jsdom
import StarterKit from '@tiptap/starter-kit'
import * as z from 'zod/mini'
import { describe, expect, it } from 'vitest'
import { createTestEditor, containerPlugin, defineContainerBlock, insertContainer } from '..'

const section = defineContainerBlock({
  type: 'section',
  title: 'Section',
  description: 'A test container',
  schema: z.object({ open: z._default(z.boolean(), true), title: z._default(z.string(), '') }),
  template: () => ({ open: true, title: '' }),
  render: (_props, { children }) => children,
})

const make = (content: Parameters<typeof createTestEditor>[0]['content'] = '<p></p>') =>
  createTestEditor({
    plugins: [{ id: 'text', extensions: [StarterKit] }, containerPlugin(section)],
    content,
  })

const shape = (editor: ReturnType<typeof make>['editor']) =>
  editor.state.doc.content.content.map((node) => ({
    type: node.type.name,
    children: node.content.content.map((child) => `${child.type.name}:${child.textContent}`),
  }))

describe('container blocks', () => {
  it('inserts as a real node with one empty paragraph inside', () => {
    const { editor, destroy } = make()
    expect(insertContainer(editor, section)).toBe(true)
    expect(shape(editor)[0]).toEqual({ type: 'sectionBlock', children: ['paragraph:'] })
    destroy()
  })

  it('holds real child blocks, not a text prop', () => {
    const { editor, destroy } = make({
      type: 'doc',
      content: [
        {
          type: 'sectionBlock',
          attrs: { props: { open: true, title: 'Details' } },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'lead' }] },
            {
              type: 'bulletList',
              content: [
                { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] },
                { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }] },
              ],
            },
          ],
        },
      ],
    })
    const container = editor.state.doc.firstChild
    expect(container?.type.name).toBe('sectionBlock')
    expect(container?.childCount).toBe(2)
    expect(container?.child(1).type.name).toBe('bulletList')
    expect(container?.child(1).childCount).toBe(2)
    destroy()
  })

  it('round-trips through stored JSON with its children and props', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'sectionBlock',
          attrs: { props: { open: false, title: 'Details' } },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'lead' }] },
            {
              type: 'bulletList',
              content: [
                { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] },
              ],
            },
            { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'quoted' }] }] },
          ],
        },
      ],
    }
    const first = make(doc)
    const stored = first.editor.getJSON()
    first.destroy()
    const again = make(stored)
    expect(again.editor.getJSON()).toEqual(stored)
    const container = again.editor.state.doc.firstChild
    expect(container?.type.name).toBe('sectionBlock')
    expect(container?.childCount).toBe(3)
    expect(container?.attrs.props).toEqual({ open: false, title: 'Details' })
    again.destroy()
  })

  it('keeps unknown props out and rejects invalid ones', () => {
    expect(section.parseProps({ open: false, title: 'x', extra: 1 })).toEqual({
      ok: true,
      props: { open: false, title: 'x' },
    })
    expect(section.parseProps({ open: 'yes' }).ok).toBe(false)
  })

  it('names its node from its type so stored documents stay readable', () => {
    expect(section.nodeName).toBe('sectionBlock')
    expect(section.node.name).toBe('sectionBlock')
  })
})
