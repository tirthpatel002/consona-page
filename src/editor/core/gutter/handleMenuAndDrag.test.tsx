// @vitest-environment jsdom
import { Node, mergeAttributes } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { moveBlocksTo } from '../operations/operations'
import { createTestEditor } from '../testing/createTestEditor'
import { BlockHandleMenu } from './BlockHandleMenu'
import { COLOR_SECTION, composeBlockMenu, filterBlockMenuSections, type BlockMenuSection } from './composeBlockMenu'
import { planContainerDrop, type ContainerDropCandidate } from './dropTarget'
import { resolveContainerDropTarget } from './pointerDrag'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

describe('BlockHandleMenu search, Color submenu, and shortcut labels', () => {
  const sampleSections = (): { sections: BlockMenuSection[]; ran: ReturnType<typeof vi.fn> } => {
    const ran = vi.fn()
    const sections: BlockMenuSection[] = [
      {
        id: 'color',
        items: [
          {
            id: 'color',
            label: COLOR_SECTION,
            keywords: ['color', 'text', 'background'],
            select: () => undefined,
            submenu: [
              {
                id: 'block:fg-blue',
                label: 'Blue text',
                swatch: { kind: 'fg', color: 'blue' },
                keywords: ['blue', 'text', 'color'],
                select: () => ran('fg-blue'),
              },
              {
                id: 'block:bg-yellow',
                label: 'Yellow background',
                swatch: { kind: 'bg', color: 'yellow' },
                keywords: ['yellow', 'background', 'color'],
                select: () => ran('bg-yellow'),
              },
            ],
          },
        ],
      },
      {
        id: 'actions',
        items: [
          { id: 'block:duplicate', label: 'Duplicate', shortcut: '⌘D', select: () => ran('duplicate') },
          { id: 'block:copy-link', label: 'Copy link to block', shortcut: '⌥⇧L', select: () => ran('copy-link') },
          { id: 'block:delete', label: 'Delete', shortcut: 'Del', danger: true, select: () => ran('delete') },
        ],
      },
    ]
    return { sections, ran }
  }

  it('filters actions immediately by typing dup, copy, del, color, or nested color name', () => {
    const { sections } = sampleSections()
    expect(filterBlockMenuSections(sections, 'dup').flatMap((s) => s.items.map((i) => i.id))).toEqual([
      'block:duplicate',
    ])
    expect(filterBlockMenuSections(sections, 'copy').flatMap((s) => s.items.map((i) => i.id))).toEqual([
      'block:copy-link',
    ])
    expect(filterBlockMenuSections(sections, 'del').flatMap((s) => s.items.map((i) => i.id))).toEqual(['block:delete'])
    expect(filterBlockMenuSections(sections, 'color').flatMap((s) => s.items.map((i) => i.id))).toEqual(['color'])
    // Searching a nested choice lifts it directly as a selectable row.
    expect(filterBlockMenuSections(sections, 'blue').flatMap((s) => s.items.map((i) => i.id))).toEqual([
      'block:fg-blue',
    ])
  })

  it('focuses quick-search on open, renders shortcut labels, and runs filtered action on Enter', () => {
    const { sections, ran } = sampleSections()
    const onClose = vi.fn()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    act(() =>
      root.render(
        <BlockHandleMenu sections={sections} getAnchor={() => new DOMRect(40, 40, 20, 20)} onClose={onClose} />,
      ),
    )

    const input = document.querySelector<HTMLInputElement>('.page-handle-menu__search')
    expect(input).not.toBeNull()
    expect(document.activeElement).toBe(input)
    expect([...document.querySelectorAll('.page-handle-menu__shortcut')].map((k) => k.textContent)).toEqual([
      '⌘D',
      '⌥⇧L',
      'Del',
    ])

    // Simulate typing "dup" into the search input
    act(() => {
      if (!input) return
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, 'dup')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const visibleItems = [...document.querySelectorAll('[role="menuitem"]')]
    expect(visibleItems).toHaveLength(1)
    expect(visibleItems[0]?.getAttribute('data-action')).toBe('block:duplicate')

    act(() => {
      input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(ran).toHaveBeenCalledWith('duplicate')
    expect(onClose).toHaveBeenCalledWith(false)

    act(() => root.unmount())
  })

  it('composeBlockMenu groups COLOR_SECTION into a Color flyout submenu', () => {
    const { editor, destroy } = createTestEditor({
      plugins: [{ id: 'base', extensions: [StarterKit] }],
      content: '<p>Hello</p>',
    })
    const node = editor.state.doc.child(0)
    const sections = composeBlockMenu({
      target: { pos: 0, node, nodeType: 'paragraph', blockType: 'paragraph', isEmbed: false, props: {} },
      propsActions: [],
      blockActions: [
        {
          id: 'fg-red',
          label: 'Red text',
          section: COLOR_SECTION,
          swatch: { kind: 'fg', color: 'red' },
          run: () => undefined,
        },
        { id: 'dup', label: 'Duplicate', shortcut: '⌘D', run: () => undefined },
      ],
      applyProps: () => undefined,
      runAction: () => undefined,
    })
    expect(sections[0]?.id).toBe('color')
    expect(sections[0]?.items[0]?.submenu?.[0]?.id).toBe('fg-red')
    expect(sections[1]?.items[0]?.shortcut).toBe('⌘D')
    destroy()
  })
})

describe('drag-into-containers geometry & execution', () => {
  it('plans drops into nested containers and refuses self-drop', () => {
    const candidates: ContainerDropCandidate[] = [
      {
        pos: 10,
        nodeSize: 30,
        depth: 0,
        rect: { left: 100, right: 500, top: 100, bottom: 260 },
        innerRect: { left: 120, right: 480, top: 120, bottom: 240 },
        children: [
          { pos: 11, nodeSize: 10, rect: { left: 120, right: 480, top: 120, bottom: 160 } },
          { pos: 21, nodeSize: 10, rect: { left: 120, right: 480, top: 170, bottom: 210 } },
        ],
      },
    ]

    // Dragging an outside block [0, 8) into the bottom half of child 1 -> inserts at pos 21
    const plan = planContainerDrop(candidates, { x: 250, y: 155 }, { from: 0, to: 8 })
    expect(plan).not.toBeNull()
    expect(plan?.containerPos).toBe(10)
    expect(plan?.insertPos).toBe(21)

    // Dragging the container itself [10, 40) cannot drop into itself
    expect(planContainerDrop(candidates, { x: 250, y: 155 }, { from: 10, to: 40 })).toBeNull()

    // Pointer in the top outer 3px edge falls through to top-level drop
    expect(planContainerDrop(candidates, { x: 250, y: 102 }, { from: 0, to: 8 })).toBeNull()
  })

  it.each(['toggleBlock', 'calloutBlock', 'card', 'tabPanel'] as const)(
    'resolves and commits dragging a paragraph into %s as one undoable step',
    (containerName) => {
      const ContainerNode = Node.create({
        name: containerName,
        group: 'block',
        content: 'block+',
        defining: true,
        isolating: true,
        parseHTML: () => [{ tag: `div[data-test-container="${containerName}"]` }],
        renderHTML: ({ HTMLAttributes }) => [
          'div',
          mergeAttributes(HTMLAttributes, { 'data-test-container': containerName }),
          0,
        ],
      })

      const { editor, destroy } = createTestEditor({
        plugins: [{ id: 'test', extensions: [StarterKit, ContainerNode] }],
        content: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Move me' }] },
            { type: containerName, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Inside' }] }] },
          ],
        },
      })

      const firstSize = editor.state.doc.child(0).nodeSize
      const containerPos = firstSize
      const innerChildPos = containerPos + 1

      // Stub bounding rects in jsdom
      const containerDom = editor.view.nodeDOM(containerPos) as HTMLElement
      const childDom = editor.view.nodeDOM(innerChildPos) as HTMLElement
      vi.spyOn(containerDom, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 400, 120))
      vi.spyOn(childDom, 'getBoundingClientRect').mockReturnValue(new DOMRect(110, 120, 380, 40))

      const proposal = resolveContainerDropTarget(editor, { x: 250, y: 155, from: 0, to: firstSize })
      expect(proposal).not.toBeNull()
      proposal?.commit()

      // Container is now the first top-level block and holds both paragraphs (StarterKit may append a trailing empty p).
      const movedContainer = editor.state.doc.child(0)
      expect(movedContainer.type.name).toBe(containerName)
      expect(movedContainer.childCount).toBe(2)
      expect(movedContainer.child(0).textContent).toBe('Inside')
      expect(movedContainer.child(1).textContent).toBe('Move me')

      // Undo restores original top-level layout in one step.
      editor.commands.undo()
      expect(editor.state.doc.child(0).type.name).toBe('paragraph')
      expect(editor.state.doc.child(0).textContent).toBe('Move me')
      expect(editor.state.doc.child(1).type.name).toBe(containerName)
      expect(editor.state.doc.child(1).childCount).toBe(1)

      // Direct moveBlocksTo also works into index 0 inside the container.
      expect(moveBlocksTo.run(editor, 0, firstSize, innerChildPos)).toBe(true)
      expect(editor.state.doc.child(0).type.name).toBe(containerName)
      expect(editor.state.doc.child(0).child(0).textContent).toBe('Move me')
      expect(editor.state.doc.child(0).child(1).textContent).toBe('Inside')
      destroy()
    },
  )
})
