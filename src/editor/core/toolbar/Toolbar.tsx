import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import type { BlockModule } from '../block/types'
import type { PanelDefinition } from '../plugin/types'
import { insertBlock } from '../operations/operations'
import { Popover } from '../ui/Popover'
import { PanelToggleButton } from './PanelToggleButton'
import { ToolbarButton } from './ToolbarButton'
import type { ToolbarItem } from './types'

interface ToolbarProps {
  readonly editor: Editor
  /** Optional document title. Prefer the banner for the page name so the toolbar stays tools-only. */
  readonly title?: string
  readonly items: readonly ToolbarItem[]
  readonly blocks: ReadonlyMap<string, BlockModule>
  readonly panels: readonly PanelDefinition[]
  readonly openPanels: ReadonlySet<string>
  readonly onTogglePanel: (id: string) => void
  /** App tools after the spacer (icon buttons that belong with the chrome). */
  readonly end?: ReactNode
}

/** Groups kept inline when the toolbar is narrow; the rest go behind one overflow button. */
const NARROW_INLINE_GROUPS = 2

/** True at phone and tablet widths, where the full row of controls does not fit. */
function useNarrowToolbar(): boolean {
  // Wide enough to hold the whole row on a desktop window, narrow enough that it never has to wrap.
  const query = '(max-width: 62rem)'
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
  )
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const list = window.matchMedia(query)
    const update = () => {
      setNarrow(list.matches)
    }
    update()
    list.addEventListener('change', update)
    return () => {
      list.removeEventListener('change', update)
    }
  }, [])
  return narrow
}

function groupItems(items: readonly ToolbarItem[]): ToolbarItem[][] {
  const groups = new Map<string, ToolbarItem[]>()
  for (const item of items) groups.set(item.group, [...(groups.get(item.group) ?? []), item])
  return [...groups.values()]
}

export function Toolbar({ editor, title, items, blocks, panels, openPanels, onTogglePanel, end }: ToolbarProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      active: items.map((item) => item.isActive?.(current) ?? false),
      enabled: items.map((item) => item.isEnabled?.(current) ?? current.isEditable),
    }),
    equalityFn: (a, b) =>
      b !== null &&
      a.active.length === b.active.length &&
      a.active.every((value, i) => value === b.active[i]) &&
      a.enabled.every((value, i) => value === b.enabled[i]),
  })

  const narrow = useNarrowToolbar()
  const groups = groupItems(items)
  const inlineGroups = narrow ? groups.slice(0, NARROW_INLINE_GROUPS) : groups
  const overflowGroups = narrow ? groups.slice(NARROW_INLINE_GROUPS) : []

  return (
    <header className="page-toolbar">
      {title ? <strong className="page-toolbar__title">{title}</strong> : null}
      {inlineGroups.map((group) => (
        <div className="page-toolbar__group" key={group[0]?.group}>
          {group.map((item) => (
            <ToolbarButton
              key={item.id}
              editor={editor}
              item={item}
              active={state.active[items.indexOf(item)] ?? false}
              enabled={state.enabled[items.indexOf(item)] ?? true}
            />
          ))}
        </div>
      ))}
      {narrow ? (
        <ToolbarOverflow
          editor={editor}
          groups={overflowGroups}
          allItems={items}
          active={state.active}
          enabled={state.enabled}
          panels={panels}
          openPanels={openPanels}
          onTogglePanel={onTogglePanel}
          end={end}
        />
      ) : null}
      {blocks.size > 0 && <InsertBlockMenu editor={editor} blocks={blocks} />}
      <span className="page-toolbar__spacer" />
      {narrow
        ? null
        : panels.map((panel) => (
            <PanelToggleButton
              key={panel.id}
              editor={editor}
              panel={panel}
              pressed={openPanels.has(panel.id)}
              onToggle={() => onTogglePanel(panel.id)}
            />
          ))}
      {narrow ? null : end}
    </header>
  )
}

/** The controls that do not fit inline, behind one button. */
function ToolbarOverflow({
  editor,
  groups,
  allItems,
  active,
  enabled,
  panels,
  openPanels,
  onTogglePanel,
  end,
}: {
  readonly editor: Editor
  readonly groups: readonly (readonly ToolbarItem[])[]
  readonly allItems: readonly ToolbarItem[]
  readonly active: readonly boolean[]
  readonly enabled: readonly boolean[]
  readonly panels: readonly PanelDefinition[]
  readonly openPanels: ReadonlySet<string>
  readonly onTogglePanel: (id: string) => void
  readonly end?: ReactNode
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={button}
        type="button"
        className="page-toolbar__more"
        aria-label="More tools"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          setAnchor(anchor ? null : (button.current?.getBoundingClientRect() ?? null))
        }}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} label="More tools">
          <div className="page-toolbar-more">
            {groups.map((group) => (
              <div className="page-toolbar-more__group" key={group[0]?.group ?? 'group'}>
                <span className="page-toolbar-more__label">{group[0]?.group}</span>
                <div className="page-toolbar-more__items">
                  {group.map((item) => (
                    <ToolbarButton
                      key={item.id}
                      editor={editor}
                      item={item}
                      active={active[allItems.indexOf(item)] ?? false}
                      enabled={enabled[allItems.indexOf(item)] ?? true}
                    />
                  ))}
                </div>
              </div>
            ))}
            {panels.length > 0 || end ? (
              <div className="page-toolbar-more__group">
                <span className="page-toolbar-more__label">Tools</span>
                <div className="page-toolbar-more__items">
                  {panels.map((panel) => (
                    <PanelToggleButton
                      key={panel.id}
                      editor={editor}
                      panel={panel}
                      pressed={openPanels.has(panel.id)}
                      onToggle={() => {
                        onTogglePanel(panel.id)
                        setAnchor(null)
                      }}
                    />
                  ))}
                  {end}
                </div>
              </div>
            ) : null}
          </div>
        </Popover>
      ) : null}
    </>
  )
}

/** "+ Insert block": a searchable popover that looks like the slash menu (title and one-line description). */
function InsertBlockMenu({
  editor,
  blocks,
}: {
  readonly editor: Editor
  readonly blocks: ReadonlyMap<string, BlockModule>
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const [query, setQuery] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  const q = query.trim().toLowerCase()
  const shown = [...blocks.values()].filter(
    (b) =>
      q === '' ||
      b.title.toLowerCase().includes(q) ||
      (b.description ?? '').toLowerCase().includes(q) ||
      (b.keywords ?? []).some((k) => k.toLowerCase().includes(q)),
  )
  const close = () => {
    setAnchor(null)
    setQuery('')
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        className="page-toolbar__insert"
        aria-label="Insert block"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        disabled={!editor.isEditable}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (anchor) close()
          else setAnchor(button.current?.getBoundingClientRect() ?? null)
        }}
      >
        + Insert block
      </button>
      {anchor ? (
        <Popover anchor={anchor} onClose={close} label="Insert block">
          <div className="page-insert-menu">
            <input
              className="page-insert-menu__search"
              aria-label="Search blocks"
              placeholder="Search blocks…"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.currentTarget.value)
              }}
              onKeyDown={(e) => {
                const first = shown[0]
                if (e.key === 'Enter' && first) {
                  insertBlock.run(editor, first.type)
                  close()
                }
              }}
            />
            {shown.length === 0 ? <div className="page-slash-menu__empty">No matches</div> : null}
            {shown.map((block) => (
              <button
                key={block.type}
                type="button"
                className="page-insert-menu__item"
                onClick={() => {
                  insertBlock.run(editor, block.type)
                  close()
                }}
              >
                <span>{block.title}</span>
                {block.description ? <small>{block.description}</small> : null}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  )
}
