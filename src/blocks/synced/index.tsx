import { useEffect, useRef, useState } from 'react'
import StarterKit from '@tiptap/starter-kit'
import { Editor } from '@tiptap/core'
import { EditorContent } from '@tiptap/react'
import * as z from 'zod/mini'
import { blockPlugin, defineBlock, type JsonObject, type PageStore } from '../../editor/core'
import './synced.css'

/** Where the shared body lives in the page store: one doc per sync id, outside any single page. */
export const syncedKey = (syncId: string) => `synced:${syncId}`

const syncedSchema = z.object({ syncId: z.string().check(z.minLength(1)) })

type SyncedProps = z.infer<typeof syncedSchema>

const newSyncId = () =>
  `sync${typeof crypto === 'undefined' ? String(Date.now()) : crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`

const SAVE_DEBOUNCE_MS = 300

/**
 * One shared body shown in many places. Each copy is a small editor over the same stored doc; writes go
 * through the page store, so every other copy refreshes from its subscription. Last writer wins per doc.
 */
function SyncedBody({
  pages,
  syncId,
  editable,
}: {
  readonly pages: PageStore
  readonly syncId: string
  readonly editable: boolean
}) {
  const [editor, setEditor] = useState<Editor | null>(null)
  const [failed, setFailed] = useState(false)
  const [empty, setEmpty] = useState(true)
  const lastWrite = useRef(0)
  const selfWrites = useRef(0)
  const editableRef = useRef(editable)

  useEffect(() => {
    editableRef.current = editable
    if (editor && !editor.isDestroyed) editor.setEditable(editable)
  }, [editor, editable])

  useEffect(() => {
    let cancelled = false
    let instance: Editor | null = null
    let saveTimer: ReturnType<typeof setTimeout> | null = null
    let pendingDoc: JsonObject | null = null

    const flush = () => {
      if (saveTimer !== null) {
        clearTimeout(saveTimer)
        saveTimer = null
      }
      if (!pendingDoc) return
      const doc = pendingDoc
      pendingDoc = null
      selfWrites.current += 1
      void pages
        .put(syncedKey(syncId), doc)
        .then((written) => {
          lastWrite.current = written.revision
          selfWrites.current -= 1
        })
        .catch(() => {
          selfWrites.current -= 1
        })
    }

    void pages.get(syncedKey(syncId)).then(
      (stored) => {
        if (cancelled) return
        instance = new Editor({
          extensions: [StarterKit],
          content: stored?.doc ?? { type: 'doc', content: [{ type: 'paragraph' }] },
          editable: editableRef.current,
          onUpdate: ({ editor: e }) => {
            setEmpty(e.isEmpty)
            pendingDoc = e.getJSON() as JsonObject
            if (saveTimer !== null) clearTimeout(saveTimer)
            saveTimer = setTimeout(flush, SAVE_DEBOUNCE_MS)
          },
        })
        setEmpty(instance.isEmpty)
        setEditor(instance)
      },
      () => {
        if (!cancelled) setFailed(true)
      },
    )
    return () => {
      cancelled = true
      flush()
      instance?.destroy()
      setEditor(null)
    }
  }, [pages, syncId])

  // Another copy (or another tab) wrote: pull the shared doc in, unless it is just our own echo.
  useEffect(() => {
    if (!pages.subscribe || !editor) return
    return pages.subscribe((change) => {
      if (change.id !== syncedKey(syncId) || change.revision === null) return
      if (change.revision <= lastWrite.current || selfWrites.current > 0) return
      void pages.get(syncedKey(syncId)).then((stored) => {
        if (!stored || stored.revision <= lastWrite.current || editor.isDestroyed) return
        if (JSON.stringify(stored.doc) === JSON.stringify(editor.getJSON())) {
          lastWrite.current = stored.revision
          return
        }
        lastWrite.current = stored.revision
        editor.commands.setContent(stored.doc, { emitUpdate: false })
        setEmpty(editor.isEmpty)
      })
    })
  }, [pages, syncId, editor])
  if (failed) return <p className="page-synced__problem">This synced block could not be loaded.</p>
  return (
    <div className="page-synced" data-sync={syncId} data-empty={editor && empty ? 'true' : undefined}>
      {editor ? <EditorContent editor={editor} /> : <p className="page-synced__loading">Loading…</p>}
      {editor && empty && editable ? (
        <span className="page-synced__hint" aria-hidden="true">
          Shared block: type here and every copy updates
        </span>
      ) : null}
    </div>
  )
}

export interface SyncedHost {
  readonly pages: PageStore
}

export function createSyncedPlugin(host: SyncedHost) {
  const block = defineBlock<SyncedProps>({
    type: 'synced',
    title: 'Synced block',
    description: 'One body shared in many places',
    keywords: ['sync', 'shared', 'mirror', 'reuse'],
    schema: syncedSchema,
    template: () => ({ syncId: newSyncId() }),
    ops: { write: true, hint: 'syncId: shared body key; copies of the block stay in sync' },
    render: (props, { editable }) => <SyncedBody pages={host.pages} syncId={props.syncId} editable={editable} />,
  })
  return blockPlugin(block)
}
