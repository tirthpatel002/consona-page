/** F1 comments (local-first). Fallback local author when the host does not provide `currentActor`. */
export const COMMENT_AUTHOR = 'You'

/** Quick emoji reactions supported on individual comment messages. */
export const COMMENT_REACTION_EMOJIS = ['👍', '❤️', '👀', '🎉', '🚀'] as const
export type CommentReactionEmoji = (typeof COMMENT_REACTION_EMOJIS)[number]

export interface CommentsPluginOptions {
  /** Author name for new threads, replies, and reactions (defaults to `'You'`). */
  readonly currentActor?: string | (() => string)
  /** Render inline margin comment popovers beside commented blocks (default: `true`). */
  readonly inlineMargin?: boolean
}

export interface CommentMessage {
  readonly id: string
  readonly author: string
  readonly text: string
  readonly createdAt: number
  readonly editedAt?: number
  /** Set when this message is a reply to another message in the same thread. */
  readonly parentId?: string
  /** Emoji reactions mapped to the list of actors who reacted. */
  readonly reactions?: Record<string, string[]>
}

export interface CommentThread {
  readonly id: string
  /**
   * Text-anchored threads live as a `comment` mark with this thread id in the document, so the
   * anchor maps through edits/undo/redo/version-restore automatically (marks travel with the
   * content). `orphaned` is set when the marked range left the document (text deleted); the
   * thread is kept for the user to resolve or delete - never silently dropped.
   */
  readonly orphaned?: boolean
  /** 'text': comment mark on a range. 'block': commentThread attribute on the block node. */
  readonly anchorKind: 'text' | 'block'
  readonly messages: readonly CommentMessage[]
  readonly status: 'open' | 'resolved'
  readonly createdAt: number
}

/** Storage format for the persisted thread list. */
export const COMMENTS_FORMAT = 1
