import { useState } from 'react'
import { ChevronLeft, ChevronRight, SmilePlus } from 'lucide-react'
import { Icon, lucideStrokeForSize, Popover } from '../../editor/core'
import { EditableText } from '../callout/EditableText'
import { addTab, reorderTabs, TAB_ICONS, type TabItem } from './model'

export interface TabsViewProps {
  readonly tabs: readonly TabItem[]
  /** Set when the tabs can be edited; receives the whole tab list as one update. Returns false to reject. */
  readonly onEdit?: (next: readonly TabItem[]) => boolean
}

function TabIconPicker({
  icon,
  tabTitle,
  onPick,
}: {
  readonly icon?: string
  readonly tabTitle: string
  readonly onPick: (nextIcon: string | undefined) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      label={`Icon for tab ${tabTitle}`}
      open={open}
      onOpenChange={setOpen}
      className="page-tabs__icon-popover"
      trigger={({ open: isOpen, toggle }) => (
        <button
          type="button"
          className={`page-tabs__icon-btn${icon ? ' has-icon' : ''}`}
          aria-label={`Set icon for tab ${tabTitle}`}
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
              onPick(undefined)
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

/** A plain React component: tab headers switch the visible body; titles, icons, order and body edit inline. */
export function Tabs({ tabs, onEdit }: TabsViewProps) {
  const [activeId, setActiveId] = useState<string | undefined>(tabs[0]?.id)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0]
  if (!active) return <div className="page-tabs page-block__shell page-tabs--empty">Empty tabs</div>

  const patch = (next: TabItem[]) => onEdit?.(next) ?? false

  const move = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= tabs.length) return
    patch(reorderTabs(tabs, fromIndex, toIndex))
  }

  return (
    <div className="page-tabs page-block__shell">
      <div className="page-tabs__headers" role="tablist">
        {tabs.map((tab, index) => {
          const isActive = tab.id === active.id
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              draggable={Boolean(onEdit && tabs.length > 1)}
              className={`page-tabs__header${isActive ? ' is-active' : ''}${dropIndex === index && dragIndex !== null && dragIndex !== index ? ' is-drop-target' : ''}`}
              onClick={() => setActiveId(tab.id)}
              onDragStart={(event) => {
                if (!onEdit) return
                setDragIndex(index)
                event.dataTransfer?.setData('text/plain', tab.id)
              }}
              onDragOver={(event) => {
                if (!onEdit || dragIndex === null) return
                event.preventDefault()
                setDropIndex(index)
              }}
              onDragEnd={() => {
                setDragIndex(null)
                setDropIndex(null)
              }}
              onDrop={(event) => {
                if (!onEdit || dragIndex === null) return
                event.preventDefault()
                move(dragIndex, index)
                setDragIndex(null)
                setDropIndex(null)
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key === 'Enter') {
                  setActiveId(tab.id)
                  return
                }
                if (onEdit && event.altKey && event.key === 'ArrowLeft') {
                  event.preventDefault()
                  move(index, index - 1)
                } else if (onEdit && event.altKey && event.key === 'ArrowRight') {
                  event.preventDefault()
                  move(index, index + 1)
                }
              }}
            >
              {onEdit ? (
                <TabIconPicker
                  icon={tab.icon}
                  tabTitle={tab.title}
                  onPick={(nextIcon) => {
                    patch(
                      tabs.map((t) => {
                        if (t.id !== tab.id) return t
                        if (nextIcon === undefined) {
                          const { icon: _removed, ...rest } = t
                          return rest
                        }
                        return { ...t, icon: nextIcon }
                      }),
                    )
                  }}
                />
              ) : tab.icon ? (
                <span className="page-tabs__icon-glyph" aria-hidden="true">
                  {tab.icon}
                </span>
              ) : null}

              {onEdit ? (
                <EditableText
                  value={tab.title}
                  label={`Title of tab ${tab.title}`}
                  className="page-tabs__title"
                  onCommit={(next) =>
                    next !== '' && patch(tabs.map((t) => (t.id === tab.id ? { ...t, title: next } : t)))
                  }
                />
              ) : (
                <span className="page-tabs__title">{tab.title}</span>
              )}

              {onEdit && tabs.length > 1 ? (
                <span className="page-tabs__actions">
                  <button
                    type="button"
                    className="page-tabs__move"
                    aria-label={`Move tab ${tab.title} left`}
                    title="Move tab left"
                    disabled={index === 0}
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation()
                      move(index, index - 1)
                    }}
                  >
                    <ChevronLeft size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="page-tabs__move"
                    aria-label={`Move tab ${tab.title} right`}
                    title="Move tab right"
                    disabled={index === tabs.length - 1}
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation()
                      move(index, index + 1)
                    }}
                  >
                    <ChevronRight size={13} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="page-tabs__remove"
                    aria-label={`Remove tab ${tab.title}`}
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation()
                      patch(tabs.filter((t) => t.id !== tab.id))
                    }}
                  >
                    <Icon name="close" size={14} strokeWidth={lucideStrokeForSize(14, 2)} />
                  </button>
                </span>
              ) : null}
            </div>
          )
        })}
        {onEdit && (
          <div className="page-tabs__add-slot">
            <button
              type="button"
              className="page-tabs__add"
              aria-label="Add tab"
              onClick={() => {
                const next = addTab(tabs)
                if (patch(next)) setActiveId(next[next.length - 1]?.id)
              }}
            >
              <Icon name="plus" size={14} strokeWidth={lucideStrokeForSize(14, 2)} />
            </button>
          </div>
        )}
      </div>
      <div className="page-tabs__body" role="tabpanel" key={active.id}>
        {onEdit ? (
          <EditableText
            value={active.body}
            label={`Content of tab ${active.title}`}
            className="page-tabs__content"
            multiline
            placeholder="Write something…"
            onCommit={(next) => patch(tabs.map((t) => (t.id === active.id ? { ...t, body: next } : t)))}
          />
        ) : (
          <span className="page-tabs__content">{active.body}</span>
        )}
      </div>
    </div>
  )
}
