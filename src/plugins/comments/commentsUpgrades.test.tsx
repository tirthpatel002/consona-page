// @vitest-environment jsdom
import StarterKit from '@tiptap/starter-kit'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestEditor } from '../../editor/core'
import { blockCommentAnchor } from './blockAnchor'
import { commentMark } from './commentMark'
import { COMMENT_REACTION_EMOJIS, CommentStore, createCommentsPlugin, getCommentStore, setCommentsHost } from './index'
import { MarginCommentPopover } from './MarginCommentPopover'
import { anchorBlockCommentThread } from './operations'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let seq = 0

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  setCommentsHost(null)
  document.body.innerHTML = ''
})

describe('comments currentActor and emoji reactions', () => {
  it('uses configured currentActor with fallback to You', () => {
    seq += 1
    const defaultStore = new CommentStore(`test:actor:default:${seq}`)
    expect(defaultStore.createThread('default actor').messages[0]?.author).toBe('You')

    seq += 1
    const customStore = new CommentStore(`test:actor:custom:${seq}`, { currentActor: 'Maya Chen' })
    const thread = customStore.createThread('from maya')
    expect(thread.messages[0]?.author).toBe('Maya Chen')
    customStore.reply(thread.id, 'reply from maya')
    expect(customStore.get(thread.id)?.messages[1]?.author).toBe('Maya Chen')

    // Host fallback applies when store has no explicit actor.
    setCommentsHost({ currentActor: () => 'Dev Patel' })
    expect(defaultStore.getActor()).toBe('Dev Patel')
  })

  it('toggles emoji reactions per actor and persists across reloads', () => {
    seq += 1
    const storageKey = `test:reactions:${seq}`
    const store = new CommentStore(storageKey, { currentActor: 'Maya' })
    const thread = store.createThread('Ship it!')
    const msgId = thread.messages[0]?.id ?? ''

    expect(COMMENT_REACTION_EMOJIS).toEqual(['👍', '❤️', '👀', '🎉', '🚀'])

    store.toggleReaction(thread.id, msgId, '🚀')
    store.toggleReaction(thread.id, msgId, '🚀', 'Dev')
    store.toggleReaction(thread.id, msgId, '👍')

    const updated = store.get(thread.id)?.messages[0]
    expect(updated?.reactions).toEqual({
      '🚀': ['Maya', 'Dev'],
      '👍': ['Maya'],
    })

    // Persists across reload
    const reloaded = new CommentStore(storageKey, { currentActor: 'Maya' })
    expect(reloaded.get(thread.id)?.messages[0]?.reactions).toEqual({
      '🚀': ['Maya', 'Dev'],
      '👍': ['Maya'],
    })

    // Toggling again removes the actor; empty emoji keys are cleaned up.
    reloaded.toggleReaction(thread.id, msgId, '👍')
    reloaded.toggleReaction(thread.id, msgId, '🚀')
    expect(reloaded.get(thread.id)?.messages[0]?.reactions).toEqual({
      '🚀': ['Dev'],
    })
  })

  it('renders inline margin comment trigger beside commented block and replies inline', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0)
      return 1
    })
    const plugin = createCommentsPlugin({ currentActor: 'Alex' })
    const { editor, destroy } = createTestEditor({
      plugins: [{ id: 'base', extensions: [StarterKit, commentMark, blockCommentAnchor] }],
      content: '<p>Paragraph with block comment</p>',
    })

    const store = getCommentStore(editor, { currentActor: 'Alex' })
    const thread = store.createThread('Looks great', 'block')
    anchorBlockCommentThread.run(editor, 0, thread.id)

    const docHost = document.createElement('div')
    docHost.className = 'page-document'
    docHost.appendChild(editor.view.dom)
    document.body.appendChild(docHost)

    const showPanel = vi.fn()
    const overlayHost = document.createElement('div')
    document.body.appendChild(overlayHost)
    const root = createRoot(overlayHost)

    act(() => {
      root.render(
        <MarginCommentPopover
          editor={editor}
          ui={{
            slash: {} as never,
            panels: { show: showPanel, hide: vi.fn(), toggle: vi.fn(), subscribe: vi.fn(), getState: vi.fn() } as never,
          }}
        />,
      )
    })

    const trigger = docHost.querySelector<HTMLButtonElement>('.page-comments__margin-trigger')
    expect(trigger).not.toBeNull()
    expect(trigger?.textContent).toContain('1')

    // Click margin trigger to open inline popover without opening sidebar.
    act(() => {
      trigger?.click()
    })
    expect(showPanel).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Looks great')
    expect(document.body.textContent).toContain('Alex')

    // Inline reply updates store directly.
    const replyInput = document.querySelector<HTMLInputElement>('.page-comments__margin-reply input')
    const replyBtn = document.querySelector<HTMLButtonElement>('.page-comments__margin-reply button')
    expect(replyInput).not.toBeNull()
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(replyInput, 'Inline reply!')
      replyInput?.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      replyBtn?.click()
    })
    expect(store.get(thread.id)?.messages.map((m) => m.text)).toEqual(['Looks great', 'Inline reply!'])
    expect(plugin.id).toBe('comments')

    act(() => root.unmount())
    destroy()
    raf.mockRestore()
  })
})
