import type { PagePlugin } from '../../editor/core'
import { blockCommentAnchor } from './blockAnchor'
import { commentMark } from './commentMark'
import { CommentComposer } from './CommentComposer'
import { CommentsAnchorSync } from './CommentsAnchorSync'
import { CommentsPanel } from './CommentsPanel'
import { CommentStore, getCommentsHost, getCommentStore, setCommentsHost } from './store'
import {
  COMMENT_AUTHOR,
  COMMENT_REACTION_EMOJIS,
  COMMENTS_FORMAT,
  type CommentMessage,
  type CommentReactionEmoji,
  type CommentsPluginOptions,
  type CommentThread,
} from './types'
import { commentsUi } from './uiStore'
import './comments.css'

export {
  COMMENT_AUTHOR,
  COMMENT_REACTION_EMOJIS,
  COMMENTS_FORMAT,
  CommentStore,
  getCommentsHost,
  getCommentStore,
  setCommentsHost,
}
export type { CommentMessage, CommentReactionEmoji, CommentsPluginOptions, CommentThread }

const openCommentCount = (editor: Parameters<typeof getCommentStore>[0]): number =>
  getCommentStore(editor)
    .list()
    .filter((thread) => thread.status === 'open').length

/**
 * Creates a configurable F1 comments plugin (host actor name, emoji reactions, inline margin popover,
 * and full sidebar panel).
 */
export function createCommentsPlugin(options?: CommentsPluginOptions): PagePlugin {
  return {
    id: 'comments',
    extensions: [commentMark, blockCommentAnchor],
    toolbarItems: [
      {
        id: 'comments:add',
        group: 'comment',
        label: 'Comment',
        title: 'Add comment',
        icon: 'comment',
        placement: 'bubble',
        popover: ({ editor, close }) => <CommentComposer editor={editor} close={close} />,
      },
    ],
    panels: [
      {
        id: 'comments',
        label: 'Comments',
        icon: 'comment',
        render: (editor, ui) => <CommentsPanel editor={editor} ui={ui} />,
        badge: {
          getCount: openCommentCount,
          subscribe: (editor, listener) => getCommentStore(editor).subscribe(listener),
        },
      },
    ],
    blockActions: [
      {
        id: 'comments:comment-block',
        label: 'Comment',
        section: 'Comments',
        run: ({ pos }) => commentsUi.openBlockComposer(pos),
      },
    ],
    overlays: [
      {
        id: 'comments:sync',
        render: (editor, ui) => <CommentsAnchorSync editor={editor} ui={ui} options={options} />,
      },
    ],
  }
}

/**
 * F1: Comments, local-first. Text- and block-anchored threads, emoji reactions, inline margin popover,
 * configurable host actor (fallback `'You'`), resolve/reopen archive, orphan-safe anchors.
 */
export const commentsPlugin: PagePlugin = createCommentsPlugin()
