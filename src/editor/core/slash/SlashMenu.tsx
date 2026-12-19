import { useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon, lucideStrokeForSize, type IconName } from '../ui/Icon'
import { useFloatingPlacement } from '../ui/placement'
import type { SlashStore } from './slashStore'
import type { SlashItem } from './types'

function inferFallbackIcon(item: SlashItem): ReactNode {
  const key = `${item.id} ${item.title}`.toLowerCase()
  let name: IconName | null = null
  if (/\bheading\s*1\b|text:h1/.test(key)) name = 'h1'
  else if (/\bheading\s*2\b|text:h2/.test(key)) name = 'h2'
  else if (/bullet/.test(key)) name = 'bullet-list'
  else if (/numbered|ordered/.test(key)) name = 'ordered-list'
  else if (/check|task|todo/.test(key)) name = 'checklist'
  else if (/quote/.test(key)) name = 'quote'
  else if (/code/.test(key)) name = 'code-block'
  else if (/column/.test(key)) name = 'columns'
  else if (/grid/.test(key)) name = 'grid'
  else if (/table|database/.test(key)) name = 'table'
  else if (/image|photo|media|video|audio/.test(key)) name = 'image'
  else if (/divider|rule/.test(key)) name = 'minus'
  else if (/callout/.test(key)) name = 'alert-circle'
  else if (/toggle/.test(key)) name = 'chevron-right'
  else if (/page|subpage/.test(key)) name = 'file-text'
  else if (/link|bookmark|embed/.test(key)) name = 'link'
  else if (/mention/.test(key)) name = 'at'
  else if (/date/.test(key)) name = 'calendar'
  else if (/tab/.test(key)) name = 'layers'
  else if (/text|paragraph/.test(key)) name = 'type'

  if (name) return <Icon name={name} size={14} strokeWidth={lucideStrokeForSize(14, 2)} />
  const glyph = item.title.trim().slice(0, 1).toUpperCase() || '•'
  return glyph
}

export function SlashMenu({ store }: { readonly store: SlashStore }) {
  const { open, items, activeIndex, anchor } = useSyncExternalStore(store.subscribe, store.getState)
  const { ref, placement } = useFloatingPlacement<HTMLDivElement>(open ? anchor : null, {
    minHeight: 160,
  })
  if (!open || !anchor) return null

  return createPortal(
    <div
      ref={ref}
      className="page-slash-menu"
      role="listbox"
      style={{
        top: placement?.top ?? anchor.bottom + 6,
        left: placement?.left ?? anchor.left,
        maxHeight: placement?.maxHeight,
        visibility: placement ? 'visible' : 'hidden',
      }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {items.length === 0 && <div className="page-slash-menu__empty">No matches</div>}
      {items.map((item, index) => {
        const showGroup = index === 0 || items[index - 1]?.group !== item.group
        return (
          <div key={`${item.group}:${item.id}`}>
            {showGroup && <div className="page-slash-menu__group">{item.group}</div>}
            <button
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              className={index === activeIndex ? 'is-active' : undefined}
              onMouseEnter={() => store.setActive(index)}
              onClick={() => store.select(index)}
            >
              <span className="page-slash-menu__icon" aria-hidden="true">
                {item.icon ?? inferFallbackIcon(item)}
              </span>
              <span className="page-slash-menu__text">
                <span className="page-slash-menu__title">{item.title}</span>
                {item.description && <small>{item.description}</small>}
              </span>
              {item.shortcut && <kbd className="page-slash-menu__shortcut">{item.shortcut}</kbd>}
            </button>
          </div>
        )
      })}
    </div>,
    document.body,
  )
}
