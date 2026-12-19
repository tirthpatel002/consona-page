import type { Editor } from '@tiptap/core'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Icon, Popover, lucideStrokeForSize, type EditorUiStores } from '../../editor/core'
import { ReactionBar } from './ReactionBar'
import { getCommentStore } from './store'
import type { CommentThread } from './types'
import { commentsUi } from './uiStore'

interface MarginCluster {
  readonly key: string
  readonly top: number
  readonly threads: readonly CommentThread[]
  readonly totalMessages: number
}

function findTopBlockElement(editorDom: HTMLElement, el: Element): HTMLElement | null {
  let cursor: Element | null = el
  while (cursor && cursor.parentElement && cursor.parentElement !== editorDom) {
    cursor = cursor.parentElement
  }
  return cursor instanceof HTMLElement && cursor.parentElement === editorDom ? cursor : null
}

function computeMarginClusters(
  editor: Editor,
  docHost: HTMLElement,
  threads: readonly CommentThread[],
): MarginCluster[] {
  const openThreads = threads.filter((thread) => thread.status === 'open' && !thread.orphaned)
  if (openThreads.length === 0) return []
  const hostRect = docHost.getBoundingClientRect()
  const byBlock = new Map<HTMLElement, { top: number; threads: CommentThread[] }>()

  for (const thread of openThreads) {
    const anchorEl = editor.view.dom.querySelector(`[data-comment-thread="${CSS.escape(thread.id)}"]`)
    if (!anchorEl) continue
    const blockEl =
      findTopBlockElement(editor.view.dom, anchorEl) ?? (anchorEl instanceof HTMLElement ? anchorEl : null)
    if (!blockEl) continue
    const existing = byBlock.get(blockEl)
    if (existing) {
      existing.threads.push(thread)
    } else {
      const rect = blockEl.getBoundingClientRect()
      byBlock.set(blockEl, { top: Math.max(0, rect.top - hostRect.top), threads: [thread] })
    }
  }

  return [...byBlock.values()].map((entry) => ({
    key: entry.threads.map((t) => t.id).join(','),
    top: entry.top,
    threads: entry.threads,
    totalMessages: entry.threads.reduce((sum, thread) => sum + thread.messages.length, 0),
  }))
}

function InlineThreadView({
  editor,
  ui,
  threads,
  onClose,
}: {
  readonly editor: Editor
  readonly ui: EditorUiStores
  readonly threads: readonly CommentThread[]
  readonly onClose: () => void
}) {
  const store = getCommentStore(editor)
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const sendReply = (threadId: string) => {
    const text = (drafts[threadId] ?? '').trim()
    if (!text) return
    store.reply(threadId, text)
    setDrafts((prev) => ({ ...prev, [threadId]: '' }))
  }

  return (
    <div className="page-comments__margin-popover">
      {threads.map((thread) => (
        <div className="page-comments__margin-thread" key={thread.id}>
          <div className="page-comments__margin-messages">
            {thread.messages.map((message) => (
              <div className="page-comments__margin-msg" key={message.id}>
                <div className="page-comments__byline">
                  <span className="page-comments__author">{message.author}</span>
                </div>
                <p className="page-comments__text">{message.text}</p>
                <ReactionBar store={store} threadId={thread.id} message={message} />
              </div>
            ))}
          </div>
          <div className="page-comments__margin-reply">
            <input
              type="text"
              aria-label="Reply to comment"
              placeholder="Reply…"
              value={drafts[thread.id] ?? ''}
              onChange={(event) => setDrafts((prev) => ({ ...prev, [thread.id]: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  sendReply(thread.id)
                }
              }}
            />
            <button type="button" disabled={!(drafts[thread.id] ?? '').trim()} onClick={() => sendReply(thread.id)}>
              Reply
            </button>
          </div>
          <div className="page-comments__margin-footer">
            <button
              type="button"
              onClick={() => {
                store.resolve(thread.id)
                if (threads.length <= 1) onClose()
              }}
            >
              Resolve
            </button>
            <button
              type="button"
              onClick={() => {
                commentsUi.select(thread.id)
                ui.panels.show('comments')
                onClose()
              }}
            >
              Open in sidebar
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Renders subtle inline margin triggers beside blocks that have active open comments,
 * opening a compact inspect/reply popover right beside the block without opening the full sidebar.
 */
export function MarginCommentPopover({ editor, ui }: { readonly editor: Editor; readonly ui: EditorUiStores }) {
  const store = getCommentStore(editor)
  const threads = useSyncExternalStore(store.subscribe, () => store.list())
  const [clusters, setClusters] = useState<readonly MarginCluster[]>([])
  const [docHost, setDocHost] = useState<HTMLElement | null>(null)
  const [openState, setOpenState] = useState<{ readonly key: string; readonly anchor: DOMRect } | null>(null)

  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      if (editor.isDestroyed) return
      const host = editor.view.dom.closest<HTMLElement>('.page-document') ?? editor.view.dom.parentElement
      setDocHost(host)
      if (!host) {
        setClusters([])
        return
      }
      setClusters(computeMarginClusters(editor, host, store.list()))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    schedule()
    editor.on('transaction', schedule)
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      editor.off('transaction', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [editor, store, threads])

  if (!docHost || clusters.length === 0) return null

  const activeCluster = openState ? (clusters.find((cluster) => cluster.key === openState.key) ?? null) : null

  return createPortal(
    <div className="page-comments__margin-layer" contentEditable={false}>
      {clusters.map((cluster) => (
        <button
          key={cluster.key}
          type="button"
          className={`page-comments__margin-trigger${activeCluster?.key === cluster.key ? ' is-active' : ''}`}
          style={{ top: cluster.top }}
          aria-label={`View ${cluster.totalMessages} ${cluster.totalMessages === 1 ? 'comment' : 'comments'} on block`}
          aria-expanded={activeCluster?.key === cluster.key}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            setOpenState((current) => (current?.key === cluster.key ? null : { key: cluster.key, anchor: rect }))
          }}
        >
          <Icon name="comment" size={12} strokeWidth={lucideStrokeForSize(12, 2)} />
          <span>{cluster.totalMessages}</span>
        </button>
      ))}
      {activeCluster && openState && (
        <Popover anchor={openState.anchor} label="Block comments" onClose={() => setOpenState(null)}>
          <InlineThreadView
            editor={editor}
            ui={ui}
            threads={activeCluster.threads}
            onClose={() => setOpenState(null)}
          />
        </Popover>
      )}
    </div>,
    docHost,
  )
}
