import { defineContainerBlock } from '../../editor/core'
import { EditableText } from './EditableText'
import { calloutContainerActions, calloutContainerSchema, calloutContainerTemplate, type CalloutContainerProps } from './model'
import type { CalloutVariant } from './model'
import './callout.css'

const ICONS: Record<CalloutVariant, string> = {
  info: 'i',
  success: '✓',
  warning: '!',
  danger: '×',
  neutral: '•',
}

/**
 * A callout whose content is real blocks. Same chrome as the embed callout (icon, optional title, variant
 * styles); the text below the title is the document itself, so lists, images and nested blocks work inside.
 */
export const calloutContainer = defineContainerBlock<CalloutContainerProps>({
  type: 'callout',
  title: 'Callout',
  description: 'Highlighted note',
  presentation: { feedback: 'shell' },
  keywords: ['note', 'alert', 'info', 'warning', 'tip'],
  schema: calloutContainerSchema,
  template: calloutContainerTemplate,
  actions: calloutContainerActions,
  ops: {
    write: true,
    hint: 'variant: info|success|warning|danger|neutral; optional title; children are real blocks',
    brief: (props) => `${props.title ?? 'Callout'} — ${props.variant}`,
  },
  render: (props, { editable, update, children }) => (
    <div className={`page-callout page-block__shell page-callout--${props.variant} page-callout--container`}>
      <span className="page-callout__icon" aria-hidden="true">
        {ICONS[props.variant]}
      </span>
      <div className="page-callout__content">
        {editable ? (
          <div className="page-callout__title" data-block-ui="">
            <EditableText
              value={props.title ?? ''}
              label="Callout title"
              className="page-callout__field page-inset-field"
              placeholder="Title (optional)"
              multiline
              onCommit={(next) => update({ ...props, title: next === '' ? undefined : next })}
            />
          </div>
        ) : props.title ? (
          <div className="page-callout__title">{props.title}</div>
        ) : null}
        <div className="page-callout__children">{children}</div>
      </div>
    </div>
  ),
})
