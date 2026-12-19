import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Icon, lucideStrokeForSize, useFloatingPlacement } from '../../editor/core'
import type { MentionStore } from './store'
import type { MentionSuggestionItem } from './types'

function itemKey(item: MentionSuggestionItem): string {
  return item.type === 'create-page' ? `create:${item.title}` : `${item.kind}:${item.id}`
}

function MentionRowIcon({ item }: { readonly item: MentionSuggestionItem }) {
  if (item.type === 'create-page') {
    return (
      <span className="page-mention-menu__icon page-mention-menu__icon--create" aria-hidden="true">
        <Icon name="file-plus" size={14} strokeWidth={lucideStrokeForSize(14, 2)} />
      </span>
    )
  }
  if (item.kind === 'person') {
    return (
      <span className="page-mention-menu__avatar" aria-hidden="true">
        {(item.label.trim()[0] ?? '?').toUpperCase()}
      </span>
    )
  }
  if (item.kind === 'date') {
    return (
      <span className="page-mention-menu__icon" aria-hidden="true">
        <Icon name="calendar" size={14} strokeWidth={lucideStrokeForSize(14, 2)} />
      </span>
    )
  }
  return (
    <span className="page-mention-menu__icon" aria-hidden="true">
      {item.icon ? item.icon : <Icon name="file-text" size={14} strokeWidth={lucideStrokeForSize(14, 2)} />}
    </span>
  )
}

/** Floating suggestion listbox for inline `@` mentions and `[[` wiki links. */
export function MentionMenu({ store }: { readonly store: MentionStore }) {
  const { open, trigger, items, activeIndex, anchor } = useSyncExternalStore(store.subscribe, store.getState)
  const { ref, placement } = useFloatingPlacement<HTMLDivElement>(open ? anchor : null, {
    minHeight: 140,
  })
  if (!open || !anchor || items.length === 0) return null

  return createPortal(
    <div
      ref={ref}
      className="page-slash-menu page-mention-menu"
      role="listbox"
      aria-label={trigger === '[[' ? 'Link to page' : 'Mention suggestions'}
      style={{
        top: placement?.top ?? anchor.bottom + 6,
        left: placement?.left ?? anchor.left,
        maxHeight: placement?.maxHeight,
        visibility: placement ? 'visible' : 'hidden',
      }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {items.map((item, index) => {
        const showGroup = index === 0 || items[index - 1]?.group !== item.group
        return (
          <div key={itemKey(item)}>
            {showGroup && <div className="page-slash-menu__group">{item.group}</div>}
            <button
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              className={index === activeIndex ? 'is-active' : undefined}
              onMouseEnter={() => store.setActive(index)}
              onClick={() => store.select(index)}
            >
              <MentionRowIcon item={item} />
              <span className="page-slash-menu__text">
                <span className="page-slash-menu__title">{item.label}</span>
                {item.type === 'mention' && item.subtitle && <small>{item.subtitle}</small>}
              </span>
            </button>
          </div>
        )
      })}
    </div>,
    document.body,
  )
}
