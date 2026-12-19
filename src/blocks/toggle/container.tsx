import { useState, type ReactNode } from 'react'
import { defineContainerBlock, Icon, lucideStrokeForSize } from '../../editor/core'
import { EditableText } from '../callout/EditableText'
import { toggleContainerSchema, toggleContainerTemplate, type ToggleContainerProps } from './model'
import './toggle.css'

function ToggleContainerView({
  props,
  editable,
  update,
  children,
}: {
  readonly props: ToggleContainerProps
  readonly editable: boolean
  readonly update: (next: ToggleContainerProps) => boolean
  readonly children: ReactNode
}) {
  const [readerOpen, setReaderOpen] = useState<boolean | null>(null)
  const isOpen = editable ? props.open : (readerOpen ?? props.open)
  const titleRowClass = props.level
    ? `page-toggle-embed__title-row page-toggle-embed__title-row--h${String(props.level)}`
    : 'page-toggle-embed__title-row'
  return (
    <div className="page-toggle-embed page-toggle-embed--container" data-open={isOpen ? 'true' : 'false'}>
      <div className={titleRowClass} data-block-ui="">
        <button
          type="button"
          className={`page-toggle-embed__chevron${isOpen ? ' is-open' : ''}`}
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Collapse section' : 'Expand section'}
          onClick={() => {
            if (editable) update({ ...props, open: !props.open })
            else setReaderOpen(!isOpen)
          }}
        >
          <Icon name="chevron-right" size={20} strokeWidth={lucideStrokeForSize(20, 2)} />
        </button>
        {editable ? (
          <EditableText
            value={props.title}
            label="Toggle title"
            className="page-toggle-embed__title"
            placeholder="Toggle"
            multiline
            onCommit={(next) => update({ ...props, title: next })}
          />
        ) : props.title ? (
          <span className="page-toggle-embed__title">{props.title}</span>
        ) : null}
      </div>
      {children}
    </div>
  )
}

/**
 * A toggle whose section is real blocks, not a text prop: lists, images, tables and nested toggles inside it
 * are ordinary blocks with their own handles and undo. The open state and the title are the toggle's own props.
 */
export const toggleContainer = defineContainerBlock<ToggleContainerProps>({
  type: 'toggle',
  title: 'Toggle',
  description: 'Collapsible section',
  presentation: { feedback: 'inset' },
  keywords: ['collapse', 'accordion', 'details', 'section'],
  schema: toggleContainerSchema,
  template: toggleContainerTemplate,
  ops: {
    write: true,
    hint: 'open boolean; level 1-3 or null; title; children are real blocks',
    brief: (props) => `${props.open ? '▾' : '▸'} ${props.title || 'Toggle'}`,
  },
  render: (props, { editable, update, children }) => (
    <ToggleContainerView props={props} editable={editable} update={update}>
      {children}
    </ToggleContainerView>
  ),
})
