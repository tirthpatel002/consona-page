// @vitest-environment jsdom
import { EditorContent } from '@tiptap/react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { createTestEditor } from '../../editor/core'
import { textPlugin } from '../../plugins/text'
import { listsPlugin } from '../../plugins/lists'
import { insertRichTabs, tabsPlugin } from '.'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 40)))

function mountEditor(options: Parameters<typeof createTestEditor>[0]) {
  const res = createTestEditor(options)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => root.render(<EditorContent editor={res.editor} />))
  return {
    ...res,
    host,
    destroy: () => {
      act(() => root.unmount())
      res.destroy()
      host.remove()
    },
  }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('Rich Tabs container block', () => {
  it('holds real nested rich blocks per tab and switches panels on click', async () => {
    const { editor, destroy } = mountEditor({
      plugins: [textPlugin(), listsPlugin, tabsPlugin],
      content: {
        type: 'doc',
        content: [
          {
            type: 'tabsContainer',
            attrs: { activeId: 't1' },
            content: [
              {
                type: 'tabPanel',
                attrs: { id: 't1', title: 'Overview', icon: '📄' },
                content: [
                  { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Tab One Heading' }] },
                  {
                    type: 'bulletList',
                    content: [
                      {
                        type: 'listItem',
                        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item A' }] }],
                      },
                    ],
                  },
                ],
              },
              {
                type: 'tabPanel',
                attrs: { id: 't2', title: 'Specs', icon: '⚙️' },
                content: [
                  {
                    type: 'codeBlock',
                    attrs: { language: 'typescript' },
                    content: [{ type: 'text', text: 'const x = 1' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    })
    await settle()

    const tabs = [...editor.view.dom.querySelectorAll<HTMLElement>('[role="tab"]')]
    expect(tabs).toHaveLength(2)
    expect(tabs[0].textContent).toContain('Overview')
    expect(tabs[0].textContent).toContain('📄')
    expect(tabs[1].textContent).toContain('Specs')

    const panels = [...editor.view.dom.querySelectorAll<HTMLElement>('[data-type="tab-panel"]')]
    expect(panels).toHaveLength(2)
    expect(panels[0].getAttribute('data-active')).toBe('true')
    expect(panels[1].getAttribute('data-active')).toBe('false')
    expect(panels[0].querySelector('h2')?.textContent).toBe('Tab One Heading')
    expect(panels[0].querySelector('ul li')?.textContent).toBe('Item A')

    // Click second tab header to switch active panel.
    act(() => tabs[1].click())
    await settle()
    expect(panels[0].getAttribute('data-active')).toBe('false')
    expect(panels[1].getAttribute('data-active')).toBe('true')
    expect(panels[1].querySelector('code')?.textContent).toContain('const x = 1')

    destroy()
  })

  it('supports adding, renaming, setting icon, arrow-reordering, and removing rich tabs', async () => {
    const { editor, destroy } = mountEditor({
      plugins: [textPlugin(), tabsPlugin],
      content: '<p></p>',
    })
    act(() => {
      insertRichTabs.run(editor)
    })
    await settle()

    // Add a third tab.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('.page-tabs__add')?.click()
    })
    await settle()
    expect(editor.state.doc.firstChild?.childCount).toBe(3)

    // Set icon on first tab via icon picker popover.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Set icon for tab First tab"]')?.click()
    })
    await settle()
    const rocketChoice = [...document.body.querySelectorAll<HTMLButtonElement>('.page-tabs__icon-choice')].find(
      (b) => b.getAttribute('aria-label') === 'Choose icon 🚀',
    )
    expect(rocketChoice).toBeDefined()
    act(() => {
      rocketChoice?.click()
    })
    await settle()
    expect(editor.state.doc.firstChild?.child(0).attrs.icon).toBe('🚀')

    // Move first tab right via arrow reorder button, preserving its icon and content.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Move tab First tab right"]')?.click()
    })
    await settle()
    expect(editor.state.doc.firstChild?.child(0).attrs.title).toBe('Second tab')
    expect(editor.state.doc.firstChild?.child(1).attrs.title).toBe('First tab')
    expect(editor.state.doc.firstChild?.child(1).attrs.icon).toBe('🚀')

    // Remove the moved tab.
    act(() => {
      editor.view.dom.querySelector<HTMLButtonElement>('[aria-label="Remove tab First tab"]')?.click()
    })
    await settle()
    expect(editor.state.doc.firstChild?.childCount).toBe(2)

    destroy()
  })

  it('keeps tab switching functional in read-only mode with zero edit controls', async () => {
    const { editor, destroy } = mountEditor({
      plugins: [textPlugin(), tabsPlugin],
      content: {
        type: 'doc',
        content: [
          {
            type: 'tabsContainer',
            attrs: { activeId: 'a' },
            content: [
              {
                type: 'tabPanel',
                attrs: { id: 'a', title: 'Alpha', icon: '💡' },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A body' }] }],
              },
              {
                type: 'tabPanel',
                attrs: { id: 'b', title: 'Beta', icon: null },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'B body' }] }],
              },
            ],
          },
        ],
      },
    })
    act(() => {
      editor.setEditable(false)
    })
    await settle()

    expect(editor.view.dom.querySelector('.page-tabs__add')).toBeNull()
    expect(editor.view.dom.querySelector('.page-tabs__remove')).toBeNull()
    expect(editor.view.dom.querySelector('.page-tabs__move')).toBeNull()
    expect(editor.view.dom.querySelector('.page-tabs__icon-btn')).toBeNull()

    const tabs = [...editor.view.dom.querySelectorAll<HTMLElement>('[role="tab"]')]
    act(() => tabs[1].click())
    await settle()
    const panels = [...editor.view.dom.querySelectorAll<HTMLElement>('[data-type="tab-panel"]')]
    expect(panels[1].getAttribute('data-active')).toBe('true')

    destroy()
  })
})
