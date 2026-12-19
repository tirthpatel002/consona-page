// @vitest-environment jsdom
import { EditorContent } from '@tiptap/react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTestEditor } from '../../editor/core'
import { textPlugin } from '../../plugins/text'
import {
  clearCustomBlockRenderers,
  CustomBlock,
  CustomBlockHostProvider,
  customBlockPlugin,
  customBlockSchema,
  registerCustomBlockRenderer,
} from '.'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  clearCustomBlockRenderers()
  document.body.innerHTML = ''
})

describe('Custom block slot', () => {
  it('fails closed with a safe fallback card when no renderer is registered (including prototype keys)', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)

    act(() =>
      root.render(<CustomBlock kind="cuboid-surface" title="Metrics Board" config={{ view: 'summary' }} editable />),
    )
    expect(el.querySelector('[data-fail-closed="unregistered"]')).not.toBeNull()
    expect(el.textContent).toContain('Metrics Board')
    expect(el.textContent).toContain('No renderer registered for “cuboid-surface”.')

    // Prototype property lookup must NOT resolve to Object.prototype.toString or constructor.
    act(() =>
      root.render(
        <CustomBlockHostProvider host={{ renderers: {} }}>
          <CustomBlock kind="toString" config={{}} editable />
        </CustomBlockHostProvider>,
      ),
    )
    expect(el.querySelector('[data-fail-closed="unregistered"]')).not.toBeNull()

    // Invalid kind fails closed too.
    act(() => root.render(<CustomBlock kind="bad kind <script>" config={{}} editable />))
    expect(el.querySelector('[data-fail-closed="invalid"]')).not.toBeNull()
    expect(customBlockSchema.safeParse({ kind: '', config: {} }).success).toBe(false)

    act(() => root.unmount())
  })

  it('renders registered widgets via registerCustomBlockRenderer and supports config updates', () => {
    const unregister = registerCustomBlockRenderer('cuboid-surface', ({ title, config, onUpdateConfig }) => (
      <div data-testid="cuboid-widget">
        <span>{title}</span>
        <span>{String(config.metric ?? '')}</span>
        <button type="button" onClick={() => onUpdateConfig({ metric: 'ARR' })}>
          Update
        </button>
      </div>
    ))

    const onUpdate = vi.fn(() => true)
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)

    act(() =>
      root.render(
        <CustomBlock
          kind="cuboid-surface"
          title="Revenue Surface"
          config={{ metric: 'MRR' }}
          height={320}
          editable
          onUpdate={onUpdate}
        />,
      ),
    )

    expect(el.querySelector('[data-testid="cuboid-widget"]')?.textContent).toContain('MRR')
    expect(el.querySelector<HTMLElement>('.page-custom-block')?.style.minHeight).toBe('320px')

    act(() => {
      el.querySelector<HTMLButtonElement>('[data-testid="cuboid-widget"] button')?.click()
    })
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'cuboid-surface',
        title: 'Revenue Surface',
        config: { metric: 'ARR' },
        height: 320,
      }),
    )

    // Unregistering reverts live back to fail-closed fallback card.
    act(() => unregister())
    expect(el.querySelector('[data-fail-closed="unregistered"]')).not.toBeNull()

    act(() => root.unmount())
  })

  it('works as a native customBlock ProseMirror node with attrs kind, title, config, height', async () => {
    registerCustomBlockRenderer('sparkline', ({ config }) => (
      <div data-testid="sparkline-rendered">Points: {String(config.count ?? 0)}</div>
    ))

    const { editor, destroy } = createTestEditor({
      plugins: [textPlugin(), customBlockPlugin],
      content: '<p></p>',
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    act(() => root.render(<EditorContent editor={editor} />))

    act(() => {
      editor.commands.insertCustomBlock({
        kind: 'sparkline',
        title: 'Weekly Activity',
        config: { count: 7 },
        height: 220,
      })
    })
    await act(() => new Promise<void>((r) => setTimeout(r, 40)))

    const json = editor.getJSON()
    const customNode = json.content?.find((n) => n.type === 'customBlock')
    expect(customNode).toMatchObject({
      type: 'customBlock',
      attrs: {
        kind: 'sparkline',
        title: 'Weekly Activity',
        config: { count: 7 },
        height: 220,
      },
    })
    expect(editor.view.dom.querySelector('[data-testid="sparkline-rendered"]')?.textContent).toBe('Points: 7')

    // Round-trip through HTML preserves all attrs.
    const html = editor.getHTML()
    editor.commands.setContent(html)
    const afterRoundTrip = editor.getJSON().content?.find((n) => n.type === 'customBlock')
    expect(afterRoundTrip?.attrs).toMatchObject({
      kind: 'sparkline',
      title: 'Weekly Activity',
      config: { count: 7 },
      height: 220,
    })

    act(() => root.unmount())
    destroy()
  })
})
