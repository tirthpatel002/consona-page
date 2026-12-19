// @vitest-environment jsdom
import { EditorContent } from '@tiptap/react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { containerPlugin, createTestEditor } from '../../editor/core'
import { textPlugin } from '../../plugins/text'
import { toggleContainer } from '../toggle/container'
import { collectDocHeadings, tocBlock, tocPlugin } from '.'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)))

/** Renders the block the way the node view would: validated props plus a render context. */
function mount({
  headings = [] as readonly { level: number; text: string; id?: string }[],
  onDocChange,
}: {
  readonly headings?: readonly { level: number; text: string; id?: string }[]
  readonly onDocChange?: (listener: () => void) => () => void
}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const validated = tocBlock.validate({})
  if (!validated.ok) throw new Error('toc props should validate')
  act(() =>
    root.render(
      <>
        {validated.render({
          editable: true,
          updateProps: () => {},
          selectBlock: () => {},
          docHeadings: () => headings,
          ...(onDocChange ? { onDocChange } : {}),
        })}
      </>,
    ),
  )
  return { host, unmount: () => act(() => root.unmount()) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('toc block', () => {
  it('lists headings with indentation from the shallowest level', async () => {
    const { host, unmount } = mount({
      headings: [
        { level: 1, text: 'Alpha' },
        { level: 2, text: 'Beta' },
        { level: 3, text: 'Gamma' },
      ],
    })
    await settle()
    const items = [...host.querySelectorAll<HTMLElement>('.page-toc__item')]
    expect(items.map((i) => i.textContent)).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(items[0].style.paddingLeft).toBe('0rem')
    expect(Number.parseFloat(items[2].style.paddingLeft)).toBeGreaterThan(Number.parseFloat(items[1].style.paddingLeft))
    expect(host.querySelector('.page-toc')?.getAttribute('aria-label')).toBe('Table of contents')
    unmount()
  })

  it('updates when the document changes', async () => {
    let headings = [{ level: 1, text: 'Alpha' }]
    let listener: (() => void) | null = null
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const validated = tocBlock.validate({})
    if (!validated.ok) throw new Error('toc props should validate')
    act(() =>
      root.render(
        <>
          {validated.render({
            editable: true,
            updateProps: () => {},
            selectBlock: () => {},
            docHeadings: () => headings,
            onDocChange: (l) => {
              listener = l
              return () => {
                listener = null
              }
            },
          })}
        </>,
      ),
    )
    await settle()
    expect(host.textContent).toContain('Alpha')
    expect(host.textContent).not.toContain('Beta')
    headings = [
      { level: 1, text: 'Alpha' },
      { level: 1, text: 'Beta' },
    ]
    act(() => listener?.())
    await settle()
    expect(host.textContent).toContain('Beta')
    act(() => root.unmount())
  })

  it('says so when the page has no headings', async () => {
    const { host, unmount } = mount({})
    await settle()
    expect(host.querySelector('.page-toc')).toBeNull()
    expect(host.textContent).toContain('No headings on this page yet.')
    unmount()
  })

  it('has an empty props template and validates any extra keys away', () => {
    expect(tocBlock.type).toBe('toc')
    expect(tocBlock.validate({ extra: 'dropped' }).ok).toBe(true)
  })
})

describe('toc entries are links to their heading', () => {
  it('renders an anchor per heading and jumps to that block on click', async () => {
    const heading = document.createElement('h2')
    heading.setAttribute('data-block-id', 'blk_alpha')
    const scrolled: string[] = []
    heading.scrollIntoView = () => scrolled.push('blk_alpha')
    document.body.appendChild(heading)
    const { host, unmount } = mount({
      headings: [
        { level: 2, text: 'Alpha', id: 'blk_alpha' },
        { level: 2, text: 'Beta', id: 'blk_beta' },
      ],
    })
    await settle()
    const links = [...host.querySelectorAll<HTMLAnchorElement>('.page-toc__link')]
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['#blk_alpha', '#blk_beta'])
    expect(links[0].textContent).toBe('Alpha')
    act(() => links[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(scrolled).toEqual(['blk_alpha'])
    unmount()
  })

  it('leaves a heading without an id as plain text', async () => {
    const { host, unmount } = mount({ headings: [{ level: 1, text: 'No id' }] })
    await settle()
    expect(host.querySelector('.page-toc__link')).toBeNull()
    expect(host.querySelector('.page-toc__item')?.textContent).toBe('No id')
    unmount()
  })

  it('indexes toggleBlock headings (level 1-3) alongside standard headings and scrolls on click', async () => {
    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin(), containerPlugin(toggleContainer), tocPlugin],
      content: {
        type: 'doc',
        content: [
          { type: 'embedBlock', attrs: { blockType: 'toc', props: {} } },
          { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Intro' }] },
          {
            type: 'toggleBlock',
            attrs: { props: { open: true, level: 2, title: '**Toggle** Section' } },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Inside toggle' }] }],
          },
          {
            type: 'toggleBlock',
            attrs: { props: { open: true, level: null, title: 'Plain toggle (not a heading)' } },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hidden from TOC' }] }],
          },
          {
            type: 'toggleBlock',
            attrs: { props: { open: false, level: 3, title: 'Deep Details' } },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'More' }] }],
          },
        ],
      },
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<EditorContent editor={editor} />))
    await settle()

    const collected = collectDocHeadings(editor.state.doc)
    expect(collected.map((h) => [h.level, h.text, h.kind])).toEqual([
      [1, 'Intro', 'heading'],
      [2, 'Toggle Section', 'toggle'],
      [3, 'Deep Details', 'toggle'],
    ])

    const items = [...editor.view.dom.querySelectorAll<HTMLElement>('.page-toc__item')]
    expect(items.map((el) => el.textContent)).toEqual(['Intro', 'Toggle Section', 'Deep Details'])
    expect(items[0].style.paddingLeft).toBe('0rem')
    expect(items[1].style.paddingLeft).toBe('1.25rem')
    expect(items[2].style.paddingLeft).toBe('2.5rem')

    // Click the toggle heading TOC link -> scrolls cleanly to the toggleBlock DOM node.
    const togglePos = collected[1].pos
    expect(typeof togglePos).toBe('number')
    const toggleDom = typeof togglePos === 'number' ? editor.view.nodeDOM(togglePos) : null
    expect(toggleDom instanceof Element).toBe(true)
    let scrolled = false
    if (toggleDom instanceof Element) {
      toggleDom.scrollIntoView = () => {
        scrolled = true
      }
    }
    const links = [...editor.view.dom.querySelectorAll<HTMLAnchorElement>('.page-toc__link')]
    act(() => links[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
    expect(scrolled).toBe(true)

    act(() => root.unmount())
    destroy()
  })
})
