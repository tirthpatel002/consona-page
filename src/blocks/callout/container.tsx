import { defineContainerBlock } from '../../editor/core'
import { CalloutIconGlyph, CalloutIconPicker, isCustomEmojiIcon } from './CalloutPicker'
import { EditableText } from './EditableText'
import {
  calloutContainerActions,
  calloutContainerSchema,
  calloutContainerTemplate,
  type CalloutContainerProps,
} from './model'
import './callout.css'

/**
 * A callout whose content is real blocks. Same chrome as the embed callout (interactive icon/color picker,
 * optional title, variant styles); the text below the title is the document itself, so lists, images and
 * nested blocks work inside.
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
    hint: 'variant: info|success|warning|danger|neutral|purple|orange|pink|blue|green|yellow|gray; optional icon & title; children are real blocks',
    brief: (props) => `${props.title ?? 'Callout'} — ${props.variant}`,
  },
  render: (props, { editable, update, children }) => (
    <div className={`page-callout page-block__shell page-callout--${props.variant} page-callout--container`}>
      {editable ? (
        <div className="page-callout__icon-slot" data-block-ui="">
          <CalloutIconPicker
            variant={props.variant}
            icon={props.icon}
            onChange={(patch) => {
              const next: CalloutContainerProps = {
                ...props,
                ...(patch.variant !== undefined ? { variant: patch.variant } : {}),
                ...('icon' in patch ? { icon: patch.icon } : {}),
              }
              update(next)
            }}
          />
        </div>
      ) : (
        <span className={`page-callout__icon${isCustomEmojiIcon(props.icon) ? ' is-emoji' : ''}`} aria-hidden="true">
          <CalloutIconGlyph variant={props.variant} icon={props.icon} />
        </span>
      )}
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
