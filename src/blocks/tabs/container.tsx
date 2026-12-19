import { Extension, mergeAttributes, Node, type Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import { ChevronLeft, ChevronRight, SmilePlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  BLOCK_SLASH_GROUP,
  defineOperation,
  Icon,
  lucideStrokeForSize,
  NESTED_BLOCKS_STORAGE,
  Popover,
  type PagePlugin,
} from '../../editor/core'
import { EditableText } from '../callout/EditableText'
import { newTabId, reorderTabs, TAB_ICONS } from './model'
import './tabs.css'

interface TabPanelInfo {
  readonly id: string
  readonly title: string
  readonly icon: string | null
  readonly offset: number
  readonly node: PMNode
}

function readPanels(containerNode: PMNode): TabPanelInfo[] {
  const panels: TabPanelInfo[] = []
  containerNode.forEach((child, offset, index) => {
    if (child.type.name !== 'tabPanel') return
    const id = typeof child.attrs.id === 'string' && child.attrs.id.length > 0 ? child.attrs.id : `tab-${index}`
    const title =
      typeof child.attrs.title === 'string' && child.attrs.title.length > 0 ? child.attrs.title : `Tab ${index + 1}`
    const icon = typeof child.attrs.icon === 'string' && child.attrs.icon.length > 0 ? child.attrs.icon : null
    panels.push({ id, title, icon, offset, node: child })
  })
  return panels
}

function RichTabIconPicker({
  icon,
  title,
  onPick,
}: {
  readonly icon: string | null
  readonly title: string
  readonly onPick: (nextIcon: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      label={`Icon for tab ${title}`}
      open={open}
      onOpenChange={setOpen}
      className="page-tabs__icon-popover"
      trigger={({ open: isOpen, toggle }) => (
        <button
          type="button"
          className={`page-tabs__icon-btn${icon ? ' has-icon' : ''}`}
          aria-label={`Set icon for tab ${title}`}
          aria-expanded={isOpen}
          title="Change tab icon"
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            toggle(event)
          }}
        >
          {icon ? <span className="page-tabs__icon-glyph">{icon}</span> : <SmilePlus size={13} aria-hidden="true" />}
        </button>
      )}
    >
      <div className="page-tabs__icon-grid" data-block-ui="">
        {TAB_ICONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className={`page-tabs__icon-choice${icon === emoji ? ' is-active' : ''}`}
            aria-label={`Choose icon ${emoji}`}
            onClick={() => {
              onPick(emoji)
              setOpen(false)
            }}
          >
            {emoji}
          </button>
        ))}
        {icon ? (
          <button
            type="button"
            className="page-tabs__icon-clear"
            onClick={() => {
              onPick(null)
              setOpen(false)
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
    </Popover>
  )
}

function TabsContainerView({ node, editor, getPos }: ReactNodeViewProps) {
  const [editable, setEditable] = useState(editor.isEditable)
  const panels = readPanels(node)
  const defaultId =
    typeof node.attrs.activeId === 'string' && panels.some((p) => p.id === node.attrs.activeId)
      ? node.attrs.activeId
      : (panels[0]?.id ?? '')
  const [selectedId, setSelectedId] = useState<string>(defaultId)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const sync = () => setEditable(editor.isEditable)
    editor.on('transaction', sync)
    editor.on('update', sync)
    return () => {
      editor.off('transaction', sync)
      editor.off('update', sync)
    }
  }, [editor])

  const active = panels.find((p) => p.id === selectedId) ?? panels[0]
  const activeId = active?.id ?? ''
  const panelKey = panels.map((p) => p.id).join('|')

  useEffect(() => {
    const host = containerRef.current
    if (!host) return
    const panelsHost = host.querySelector('.page-tabs__panels')
    if (!panelsHost) return
    const panelIds = panelKey ? panelKey.split('|') : []
    const syncPanels = () => {
      const domPanels = [...panelsHost.querySelectorAll<HTMLElement>('[data-type="tab-panel"]')].filter(
        (panelEl) => panelEl.closest('.page-tabs__panels') === panelsHost,
      )
      domPanels.forEach((panelEl, index) => {
        const panelId = panelEl.getAttribute('data-tab-id') ?? panelIds[index] ?? ''
        const isActive = panelId === activeId
        const nextActive = isActive ? 'true' : 'false'
        const nextAria = isActive ? 'false' : 'true'
        if (panelEl.getAttribute('data-active') !== nextActive) panelEl.setAttribute('data-active', nextActive)
        if (panelEl.getAttribute('aria-hidden') !== nextAria) panelEl.setAttribute('aria-hidden', nextAria)
        if (panelEl.hidden !== !isActive) panelEl.hidden = !isActive
      })
    }
    syncPanels()
    const timer = window.setTimeout(syncPanels, 0)
    return () => window.clearTimeout(timer)
  }, [activeId, panelKey])

  const updatePanelAttr = (panel: TabPanelInfo, key: string, value: string | null): boolean => {
    const base = getPos()
    if (typeof base !== 'number') return false
    const panelPos = base + 1 + panel.offset
    editor.view.dispatch(editor.state.tr.setNodeAttribute(panelPos, key, value))
    return true
  }

  const handleAddTab = () => {
    const base = getPos()
    if (typeof base !== 'number') return
    const tabPanelType = editor.state.schema.nodes.tabPanel
    const paragraphType = editor.state.schema.nodes.paragraph
    if (!tabPanelType || !paragraphType) return
    const id = newTabId()
    const newPanel = tabPanelType.create({ id, title: `Tab ${panels.length + 1}`, icon: null }, paragraphType.create())
    const insertPos = base + node.nodeSize - 1
    editor.view.dispatch(editor.state.tr.insert(insertPos, newPanel))
    setSelectedId(id)
  }

  const handleRemoveTab = (panel: TabPanelInfo, index: number) => {
    if (panels.length <= 1) return
    const base = getPos()
    if (typeof base !== 'number') return
    const from = base + 1 + panel.offset
    const to = from + panel.node.nodeSize
    editor.view.dispatch(editor.state.tr.delete(from, to))
    if (panel.id === activeId) {
      const neighbor = panels[index - 1] ?? panels[index + 1]
      if (neighbor) setSelectedId(neighbor.id)
    }
  }

  const handleReorder = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= panels.length) return
    const base = getPos()
    if (typeof base !== 'number') return
    const reorderedNodes = reorderTabs(
      panels.map((p) => p.node),
      fromIndex,
      toIndex,
    )
    const from = base + 1
    const to = base + node.nodeSize - 1
    editor.view.dispatch(editor.state.tr.replaceWith(from, to, reorderedNodes))
  }

  return (
    <NodeViewWrapper>
      <div ref={containerRef} className="page-tabs page-tabs--rich page-block__shell" data-active-tab={activeId}>
        <div className="page-tabs__headers" role="tablist" contentEditable={false} data-block-ui="">
          {panels.map((panel, index) => {
            const isActive = panel.id === activeId
            return (
              <div
                key={panel.id}
                role="tab"
                aria-selected={isActive}
                tabIndex={0}
                draggable={editable && panels.length > 1}
                className={`page-tabs__header${isActive ? ' is-active' : ''}${dropIndex === index && dragIndex !== null && dragIndex !== index ? ' is-drop-target' : ''}`}
                onClick={() => setSelectedId(panel.id)}
                onDragStart={(event) => {
                  if (!editable) return
                  setDragIndex(index)
                  event.dataTransfer?.setData('text/plain', panel.id)
                }}
                onDragOver={(event) => {
                  if (!editable || dragIndex === null) return
                  event.preventDefault()
                  setDropIndex(index)
                }}
                onDragEnd={() => {
                  setDragIndex(null)
                  setDropIndex(null)
                }}
                onDrop={(event) => {
                  if (!editable || dragIndex === null) return
                  event.preventDefault()
                  handleReorder(dragIndex, index)
                  setDragIndex(null)
                  setDropIndex(null)
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    setSelectedId(panel.id)
                    return
                  }
                  if (editable && event.altKey && event.key === 'ArrowLeft') {
                    event.preventDefault()
                    handleReorder(index, index - 1)
                  } else if (editable && event.altKey && event.key === 'ArrowRight') {
                    event.preventDefault()
                    handleReorder(index, index + 1)
                  }
                }}
              >
                {editable ? (
                  <RichTabIconPicker
                    icon={panel.icon}
                    title={panel.title}
                    onPick={(nextIcon) => void updatePanelAttr(panel, 'icon', nextIcon)}
                  />
                ) : panel.icon ? (
                  <span className="page-tabs__icon-glyph" aria-hidden="true">
                    {panel.icon}
                  </span>
                ) : null}

                {editable ? (
                  <EditableText
                    value={panel.title}
                    label={`Title of tab ${panel.title}`}
                    className="page-tabs__title"
                    onCommit={(next) => (next.trim() ? updatePanelAttr(panel, 'title', next.trim()) : false)}
                  />
                ) : (
                  <span className="page-tabs__title">{panel.title}</span>
                )}

                {editable && panels.length > 1 ? (
                  <span className="page-tabs__actions">
                    <button
                      type="button"
                      className="page-tabs__move"
                      aria-label={`Move tab ${panel.title} left`}
                      title="Move tab left"
                      disabled={index === 0}
                      onMouseDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation()
                        handleReorder(index, index - 1)
                      }}
                    >
                      <ChevronLeft size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="page-tabs__move"
                      aria-label={`Move tab ${panel.title} right`}
                      title="Move tab right"
                      disabled={index === panels.length - 1}
                      onMouseDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation()
                        handleReorder(index, index + 1)
                      }}
                    >
                      <ChevronRight size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="page-tabs__remove"
                      aria-label={`Remove tab ${panel.title}`}
                      onMouseDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation()
                        handleRemoveTab(panel, index)
                      }}
                    >
                      <Icon name="close" size={14} strokeWidth={lucideStrokeForSize(14, 2)} />
                    </button>
                  </span>
                ) : null}
              </div>
            )
          })}

          {editable ? (
            <div className="page-tabs__add-slot">
              <button
                type="button"
                className="page-tabs__add"
                aria-label="Add tab"
                onMouseDown={(event) => event.stopPropagation()}
                onClick={handleAddTab}
              >
                <Icon name="plus" size={14} strokeWidth={lucideStrokeForSize(14, 2)} />
              </button>
            </div>
          ) : null}
        </div>

        <NodeViewContent className="page-tabs__panels" />
      </div>
    </NodeViewWrapper>
  )
}

/** One tab panel whose content is real nested ProseMirror blocks (`block+`). */
export const TabPanel = Node.create({
  name: 'tabPanel',
  content: 'block+',
  isolating: true,
  defining: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-tab-id') ?? newTabId(),
        renderHTML: (attrs) => ({ 'data-tab-id': typeof attrs.id === 'string' && attrs.id ? attrs.id : newTabId() }),
      },
      title: {
        default: 'Tab',
        parseHTML: (element) => element.getAttribute('data-tab-title') ?? 'Tab',
        renderHTML: (attrs) => ({ 'data-tab-title': String(attrs.title ?? 'Tab') }),
      },
      icon: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-tab-icon') ?? null,
        renderHTML: (attrs) =>
          typeof attrs.icon === 'string' && attrs.icon.length > 0 ? { 'data-tab-icon': attrs.icon } : {},
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="tab-panel"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'tab-panel',
        class: 'page-tabs__panel',
        role: 'tabpanel',
      }),
      0,
    ]
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div')
      dom.setAttribute('data-type', 'tab-panel')
      dom.className = 'page-tabs__panel'
      dom.setAttribute('role', 'tabpanel')
      const applyAttrs = (n: typeof node) => {
        const id = typeof n.attrs.id === 'string' && n.attrs.id ? n.attrs.id : ''
        if (id) dom.setAttribute('data-tab-id', id)
        dom.setAttribute('data-tab-title', String(n.attrs.title ?? 'Tab'))
        if (typeof n.attrs.icon === 'string' && n.attrs.icon.length > 0) dom.setAttribute('data-tab-icon', n.attrs.icon)
        else dom.removeAttribute('data-tab-icon')
      }
      applyAttrs(node)
      return {
        dom,
        contentDOM: dom,
        update(updated) {
          if (updated.type.name !== 'tabPanel') return false
          applyAttrs(updated)
          return true
        },
        ignoreMutation(mutation) {
          return mutation.type === 'attributes' && mutation.target === dom
        },
      }
    }
  },
})

/** Container holding one or more `tabPanel` children, each capable of hosting arbitrary rich blocks. */
export const TabsContainer = Node.create({
  name: 'tabsContainer',
  group: 'block',
  content: 'tabPanel+',
  isolating: true,
  defining: true,

  addAttributes() {
    return {
      activeId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-active-tab') ?? null,
        renderHTML: (attrs) =>
          typeof attrs.activeId === 'string' && attrs.activeId.length > 0 ? { 'data-active-tab': attrs.activeId } : {},
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="tabs-container"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'tabs-container',
        class: 'page-tabs page-tabs--rich page-block__shell',
      }),
      0,
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(TabsContainerView, {
      className: 'page-block',
      attrs: () => ({ 'data-block-feedback': 'shell' }),
      stopEvent: ({ event }) => {
        const target = event.target
        return target instanceof Element && target.closest('[data-block-ui]') !== null
      },
    })
  },
})

export const tabsNestedExtension = Extension.create({
  name: `${NESTED_BLOCKS_STORAGE}:tabs`,
  addStorage() {
    return { containers: ['tabPanel'] }
  },
})

/** Inserts a rich tabs container block with two starter tabs holding real block content. */
export const insertRichTabs = defineOperation('insertRichTabs', (chain) => {
  const firstId = newTabId()
  const secondId = newTabId()
  return chain.insertContent({
    type: 'tabsContainer',
    attrs: { activeId: firstId },
    content: [
      {
        type: 'tabPanel',
        attrs: { id: firstId, title: 'First tab', icon: null },
        content: [{ type: 'paragraph' }],
      },
      {
        type: 'tabPanel',
        attrs: { id: secondId, title: 'Second tab', icon: null },
        content: [{ type: 'paragraph' }],
      },
    ],
  })
})

export function insertRichTabsAtSelection(editor: Editor): boolean {
  return insertRichTabs.run(editor)
}

export const richTabsPlugin: PagePlugin = {
  id: 'tabs:rich',
  extensions: [TabsContainer, TabPanel, tabsNestedExtension],
  slashItems: [
    {
      id: 'tabs:rich-insert',
      group: BLOCK_SLASH_GROUP,
      title: 'Rich tabs',
      description: 'Tabbed panels with rich nested blocks',
      keywords: ['tabs', 'panels', 'sections', 'switcher', 'rich'],
      run: (editor) => {
        insertRichTabs.run(editor)
      },
    },
  ],
}
