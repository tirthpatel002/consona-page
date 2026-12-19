import { useState } from 'react'
import type { CommentStore } from './store'
import { COMMENT_REACTION_EMOJIS, type CommentMessage } from './types'

/** Renders existing emoji reaction pills plus a compact quick-react palette for one comment message. */
export function ReactionBar({
  store,
  threadId,
  message,
}: {
  readonly store: CommentStore
  readonly threadId: string
  readonly message: CommentMessage
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const actor = store.getActor()
  const entries = Object.entries(message.reactions ?? {}).filter(([, actors]) => actors.length > 0)

  return (
    <div className="page-comments__reactions">
      {entries.map(([emoji, actors]) => {
        const reacted = actors.includes(actor)
        return (
          <button
            key={emoji}
            type="button"
            className={`page-comments__reaction${reacted ? ' is-reacted' : ''}`}
            aria-pressed={reacted}
            title={actors.join(', ')}
            onClick={() => store.toggleReaction(threadId, message.id, emoji)}
          >
            <span>{emoji}</span>
            <span className="page-comments__reaction-count">{actors.length}</span>
          </button>
        )
      })}
      <div className="page-comments__react-wrap">
        <button
          type="button"
          className="page-comments__react-add"
          aria-label="Add reaction"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen((open) => !open)}
        >
          +☺
        </button>
        {pickerOpen && (
          <div className="page-comments__react-palette" role="group" aria-label="Choose reaction">
            {COMMENT_REACTION_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={`React with ${emoji}`}
                onClick={() => {
                  store.toggleReaction(threadId, message.id, emoji)
                  setPickerOpen(false)
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
