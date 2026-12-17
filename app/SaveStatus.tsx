import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Editor } from '@tiptap/core'

/** Always-visible save state. Errors and conflicts say what happened and what to do. */
export const inStack = (host: HTMLElement | null, node: ReactNode): ReactNode =>
  host ? createPortal(node, host) : node

export function SaveStatus({
  editor,
  errorHost,
  settingsFailed = false,
}: {
  readonly editor: Editor
  readonly errorHost: HTMLElement | null
  /** The page's lock could not be saved, so a plain "Saved" would overstate what is stored. */
  readonly settingsFailed?: boolean
}) {
  const storage = editor.storage.docPersistence
  const status = useSyncExternalStore(storage.subscribe, () => storage.status)
  const message = useSyncExternalStore(storage.subscribe, () => storage.message)

  // A save that worked is not news: it shows as a quiet word in the page's own status line. A toast for it
  // landed over the page's content, which is where the reader is looking.

  if (status === 'error') {
    return inStack(
      errorHost,
      <div className="save-status is-error" role="alert">
        <span>{message}</span>
        <button type="button" onClick={() => storage.retry?.()}>
          Try again
        </button>
      </div>,
    )
  }
  if (status === 'conflict') return inStack(errorHost, <Conflict editor={editor} message={message} />)
  if (status === 'saving') return <span className="save-state">Saving…</span>
  if (status === 'saved' && settingsFailed) return <span className="save-state">Saved, page lock not saved</span>
  return null
}

/** The page changed elsewhere. Reloading would drop what is on screen, so it needs a saved copy or a clear choice. */
function Conflict({ editor, message }: { readonly editor: Editor; readonly message: string }) {
  const [confirming, setConfirming] = useState(false)
  const download = () => {
    const blob = new Blob([JSON.stringify(editor.getJSON(), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'my-version.json'
    link.click()
    URL.revokeObjectURL(url)
  }
  return (
    <div className="save-status is-error" role="alert">
      <span>{message}</span>
      <button type="button" onClick={download}>
        Download my version
      </button>
      {confirming ? (
        <button
          type="button"
          onClick={() => {
            editor.storage.docPersistence.allowUnload?.()
            window.location.reload()
          }}
        >
          Discard my edits and reload
        </button>
      ) : (
        <button type="button" onClick={() => setConfirming(true)}>
          Reload latest…
        </button>
      )}
      {confirming && (
        <button type="button" onClick={() => setConfirming(false)}>
          Cancel
        </button>
      )}
    </div>
  )
}
