import { useRef } from 'react'
import { CalloutIconGlyph, CalloutIconPicker, isCustomEmojiIcon } from './CalloutPicker'
import { EditableText, type EditableTextHandle } from './EditableText'
import type { CalloutVariant } from './model'

export interface CalloutViewProps {
  readonly variant: CalloutVariant
  readonly title?: string
  readonly icon?: string
  readonly body: string
  /** Set when the callout can be edited in place; each field commits as one update. Returns false to reject. */
  readonly onEdit?: (field: 'title' | 'body', next: string) => boolean
  /** Optional callback to update icon or variant from the icon/color picker. */
  readonly onUpdateMeta?: (patch: { readonly variant?: CalloutVariant; readonly icon?: string | undefined }) => boolean
}

/** A plain React component: no editor knowledge. The block binding in index.tsx feeds it validated props. */
export function Callout({ variant, title, icon, body, onEdit, onUpdateMeta }: CalloutViewProps) {
  const bodyRef = useRef<EditableTextHandle>(null)

  return (
    <div className={`page-callout page-block__shell page-callout--${variant}`} role="note">
      {onEdit && onUpdateMeta ? (
        <CalloutIconPicker variant={variant} icon={icon} onChange={(patch) => void onUpdateMeta(patch)} />
      ) : (
        <span className={`page-callout__icon${isCustomEmojiIcon(icon) ? ' is-emoji' : ''}`} aria-hidden="true">
          <CalloutIconGlyph variant={variant} icon={icon} />
        </span>
      )}
      <div className="page-callout__content">
        {onEdit ? (
          <>
            <div className="page-callout__title">
              <EditableText
                value={title ?? ''}
                label="Callout title"
                className="page-callout__field page-inset-field"
                placeholder="Title (optional)"
                multiline
                enterBehavior="focusNext"
                focusNextRef={bodyRef}
                onCommit={(next) => onEdit('title', next)}
              />
            </div>
            <div className="page-callout__body">
              <EditableText
                ref={bodyRef}
                value={body}
                label="Callout text"
                className="page-callout__field page-inset-field"
                multiline
                placeholder="Write something…"
                onCommit={(next) => onEdit('body', next)}
              />
            </div>
          </>
        ) : (
          <>
            {title ? <div className="page-callout__title">{title}</div> : null}
            {body ? <div className="page-callout__body">{body}</div> : null}
          </>
        )}
      </div>
    </div>
  )
}
