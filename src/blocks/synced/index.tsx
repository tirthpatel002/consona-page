import { useEffect, useRef, useState } from 'react'
import { Editor, Extension, type AnyExtension } from '@tiptap/core'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style'
import { EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Check, Copy, RefreshCw, Unlink } from 'lucide-react'
import * as z from 'zod/mini'
import {
  blockPlugin,
  createMemoryStore,
  defineBlock,
  isJsonObject,
  type JsonObject,
  type PageStore,
} from '../../editor/core'
import './synced.css'

/** Where the shared body lives in the page store: one doc per sync id, outside any single page. */
export const syncedKey = (syncId: string) => `synced:${syncId}`

const syncedSchema = z.object({ syncId: z.string().check(z.minLength(1)) })

type SyncedProps = z.infer<typeof syncedSchema>

const newSyncId = () =>
  `sync${typeof crypto === 'undefined' ? String(Date.now()) : crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`

const SAVE_DEBOUNCE_MS = 300

export type SyncedExtensionsProvider = readonly AnyExtension[] | (() => readonly AnyExtension[])

let registeredSyncedExtensions: SyncedExtensionsProvider | null = null

/** Registers composed editor extensions to use inside synced block inner editors globally. */
export function registerSyncedExtensions(provider: SyncedExtensionsProvider | null): void {
  registeredSyncedExtensions = provider
}

/** Default rich extension set for synced blocks when no host/registry extensions are provided. */
export function createDefaultSyncedExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({ link: { openOnClick: false } }),
    TaskList.configure({ HTMLAttributes: { class: 'page-checklist' } }),
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    TextStyle,
    Color,
    BackgroundColor,
  ]
}

function resolveSyncedExtensions(hostProvider?: SyncedExtensionsProvider): AnyExtension[] {
  const source = hostProvider ?? registeredSyncedExtensions
  if (source) {
    const resolved = typeof source === 'function' ? source() : source
    if (resolved.length > 0) return [...resolved]
  }
  return createDefaultSyncedExtensions()
}

/** Builds the portable ProseMirror JSON reference for pasting/syncing this synced block elsewhere. */
export function createSyncedReference(syncId: string): JsonObject {
  return {
    type: 'embedBlock',
    attrs: {
      blockType: 'synced',
      props: { syncId },
    },
  }
}

const syncedOuterEditors = new WeakMap<Element, Editor>()
const outerEditorListeners = new Set<() => void>()

function syncedEditorDom(editor: Editor): Element | null {
  try {
    return editor.view?.dom ?? null
  } catch {
    return null
  }
}

const syncedOuterTracker = Extension.create({
  name: 'syncedOuterTracker',
  onCreate() {
    const dom = syncedEditorDom(this.editor)
    if (dom) {
      syncedOuterEditors.set(dom, this.editor)
      for (const listener of outerEditorListeners) listener()
    }
  },
  onDestroy() {
    const dom = syncedEditorDom(this.editor)
    if (dom) syncedOuterEditors.delete(dom)
  },
})

function countSyncInEditor(editor: Editor, syncId: string): number {
  let count = 0
  editor.state.doc.descendants((node) => {
    if (
      node.type.name === 'embedBlock' &&
      node.attrs.blockType === 'synced' &&
      isJsonObject(node.attrs.props) &&
      node.attrs.props.syncId === syncId
    ) {
      count += 1
    }
    return true
  })
  return count
}

function extractPlainTextFromJson(node: JsonObject): string {
  if (typeof node.text === 'string') return node.text
  if (!Array.isArray(node.content)) return ''
  return node.content
    .filter((child): child is JsonObject => isJsonObject(child))
    .map(extractPlainTextFromJson)
    .filter((t) => t.length > 0)
    .join(' ')
}

function isTreeSupportedBySchema(node: JsonObject, schemaNodes: Readonly<Record<string, unknown>>): boolean {
  const typeName = typeof node.type === 'string' ? node.type : ''
  if (!typeName || !(typeName in schemaNodes)) return false
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      if (isJsonObject(child) && !isTreeSupportedBySchema(child, schemaNodes)) return false
    }
  }
  return true
}

function sanitizeNodesForSchema(
  nodes: readonly JsonObject[],
  schemaNodes: Readonly<Record<string, unknown>>,
): JsonObject[] {
  const out: JsonObject[] = []
  for (const node of nodes) {
    if (isTreeSupportedBySchema(node, schemaNodes)) {
      out.push(node)
    } else {
      const text = extractPlainTextFromJson(node).trim()
      if (text.length > 0) {
        out.push({ type: 'paragraph', content: [{ type: 'text', text }] })
      }
    }
  }
  return out.length > 0 ? out : [{ type: 'paragraph' }]
}

function replaceSyncedWithStaticCopy(
  outerEditor: Editor,
  container: HTMLElement | null,
  syncId: string,
  nodes: readonly JsonObject[],
): boolean {
  let targetPos: number | null = null
  let targetSize = 0
  outerEditor.state.doc.descendants((node, pos) => {
    if (
      node.type.name === 'embedBlock' &&
      node.attrs.blockType === 'synced' &&
      isJsonObject(node.attrs.props) &&
      node.attrs.props.syncId === syncId
    ) {
      const dom = outerEditor.view.nodeDOM(pos)
      if (container && dom instanceof Element && dom.contains(container)) {
        targetPos = pos
        targetSize = node.nodeSize
        return false
      }
      if (targetPos === null) {
        targetPos = pos
        targetSize = node.nodeSize
      }
    }
    return true
  })
  if (targetPos === null) return false
  const content = sanitizeNodesForSchema(nodes, outerEditor.state.schema.nodes)
  return outerEditor.commands.insertContentAt({ from: targetPos, to: targetPos + targetSize }, content as object[])
}

export interface SyncedHost {
  readonly pages: PageStore
  /** Optional composed extensions for the synced inner editor (falls back to rich defaults). */
  readonly extensions?: SyncedExtensionsProvider
  /** Optional host hook returning how many pages currently reference `syncId`. */
  readonly getUsageCount?: (syncId: string) => number | Promise<number>
  /** Optional callback invoked when the user clicks "Copy & sync". */
  readonly onCopySync?: (syncId: string, reference: JsonObject) => void
  /** Optional callback invoked when the user clicks "Unsync" with a static copy of the content nodes. */
  readonly onUnsync?: (syncId: string, content: readonly JsonObject[]) => boolean | undefined
}

/**
 * One shared body shown in many places. Each copy is a rich inner editor over the same stored doc; writes go
 * through the page store, so every other copy refreshes from its subscription. Last writer wins per doc.
 */
function SyncedBody({
  host,
  syncId,
  editable,
  insertAfter,
}: {
  readonly host: SyncedHost
  readonly syncId: string
  readonly editable: boolean
  readonly insertAfter?: (nodes: readonly JsonObject[]) => boolean
}) {
  const { pages } = host
  const [editor, setEditor] = useState<Editor | null>(null)
  const [outerEditor, setOuterEditor] = useState<Editor | null>(null)
  const [failed, setFailed] = useState(false)
  const [empty, setEmpty] = useState(true)
  const [copied, setCopied] = useState(false)
  const [usageCount, setUsageCount] = useState<number>(1)
  const containerRef = useRef<HTMLDivElement>(null)
  const lastWrite = useRef(0)
  const selfWrites = useRef(0)
  const editableRef = useRef(editable)

  useEffect(() => {
    editableRef.current = editable
    if (editor && !editor.isDestroyed) editor.setEditable(editable)
  }, [editor, editable])

  useEffect(() => {
    const resolve = () => {
      const root = containerRef.current?.closest('.ProseMirror')
      const found = root ? (syncedOuterEditors.get(root) ?? null) : null
      setOuterEditor((prev) => (prev === found ? prev : found))
    }
    resolve()
    outerEditorListeners.add(resolve)
    return () => {
      outerEditorListeners.delete(resolve)
    }
  }, [])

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
          extensions: resolveSyncedExtensions(host.extensions),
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
  }, [pages, syncId, host.extensions])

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

  // Resolve usage count from host registry, enclosing editor document, or DOM copies.
  useEffect(() => {
    let alive = true
    const refreshCount = () => {
      if (host.getUsageCount) {
        void Promise.resolve(host.getUsageCount(syncId)).then(
          (count) => {
            if (alive && Number.isFinite(count) && count >= 0) setUsageCount(Math.max(1, Math.floor(count)))
          },
          () => {},
        )
        return
      }
      if (outerEditor && !outerEditor.isDestroyed) {
        setUsageCount(Math.max(1, countSyncInEditor(outerEditor, syncId)))
        return
      }
      if (typeof document !== 'undefined') {
        const matches = document.querySelectorAll(`[data-sync="${CSS.escape ? CSS.escape(syncId) : syncId}"]`).length
        setUsageCount(Math.max(1, matches))
      }
    }
    refreshCount()
    const unsubStore = pages.subscribe?.(() => refreshCount())
    if (outerEditor) outerEditor.on('transaction', refreshCount)
    return () => {
      alive = false
      unsubStore?.()
      if (outerEditor) outerEditor.off('transaction', refreshCount)
    }
  }, [host, pages, syncId, outerEditor])

  const handleCopySync = async () => {
    const reference = createSyncedReference(syncId)
    host.onCopySync?.(syncId, reference)
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(JSON.stringify(reference))
      } catch {
        // Ignore clipboard errors in restricted environments.
      }
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  const handleUnsync = () => {
    const docJson = editor && !editor.isDestroyed ? (editor.getJSON() as JsonObject) : null
    const rawContent = Array.isArray(docJson?.content) ? docJson.content : []
    const staticNodes: JsonObject[] = rawContent
      .filter((item): item is JsonObject => isJsonObject(item))
      .map((item) => JSON.parse(JSON.stringify(item)) as JsonObject)
    const nodesToInsert = staticNodes.length > 0 ? staticNodes : ([{ type: 'paragraph' }] as JsonObject[])

    if (host.onUnsync) {
      const handled = host.onUnsync(syncId, nodesToInsert)
      if (handled === true) return
    }
    if (outerEditor && !outerEditor.isDestroyed) {
      if (replaceSyncedWithStaticCopy(outerEditor, containerRef.current, syncId, nodesToInsert)) return
    }
    insertAfter?.(nodesToInsert)
  }

  if (failed) return <p className="page-synced__problem">This synced block could not be loaded.</p>

  const badgeLabel = `Synced in ${usageCount} ${usageCount === 1 ? 'page' : 'pages'}`

  return (
    <div
      ref={containerRef}
      className="page-synced"
      data-sync={syncId}
      data-empty={editor && empty ? 'true' : undefined}
    >
      {editable ? (
        <div className="page-synced__bar" contentEditable={false} data-block-ui="">
          <span className="page-synced__badge" title={badgeLabel}>
            <RefreshCw size={12} aria-hidden="true" />
            <span>{badgeLabel}</span>
          </span>
          <div className="page-synced__actions">
            <button
              type="button"
              className="page-synced__btn"
              aria-label="Copy and sync"
              onClick={() => void handleCopySync()}
            >
              {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy & sync'}</span>
            </button>
            <button
              type="button"
              className="page-synced__btn page-synced__btn--unsync"
              aria-label="Unsync"
              onClick={handleUnsync}
            >
              <Unlink size={12} aria-hidden="true" />
              <span>Unsync</span>
            </button>
          </div>
        </div>
      ) : null}
      {editor ? <EditorContent editor={editor} /> : <p className="page-synced__loading">Loading…</p>}
      {editor && empty && editable ? (
        <span className="page-synced__hint" aria-hidden="true">
          Shared block: type here and every copy updates
        </span>
      ) : null}
    </div>
  )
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
    render: (props, { editable, insertAfter }) => (
      <SyncedBody host={host} syncId={props.syncId} editable={editable} insertAfter={insertAfter} />
    ),
  })
  return blockPlugin(block, { extensions: [syncedOuterTracker] })
}

let defaultSyncedHost: SyncedHost | null = null
let fallbackHost: SyncedHost | null = null

function getDefaultSyncedHost(): SyncedHost {
  if (defaultSyncedHost) return defaultSyncedHost
  if (!fallbackHost) fallbackHost = { pages: createMemoryStore() }
  return fallbackHost
}

/** Configures the default host used by `syncedBlockPlugin` when composed directly. */
export function setDefaultSyncedHost(host: SyncedHost | null): void {
  defaultSyncedHost = host
}

/** Default ready-to-compose synced block plugin (delegates dynamically to the active host or memory fallback). */
export const syncedBlockPlugin = (() => {
  const block = defineBlock<SyncedProps>({
    type: 'synced',
    title: 'Synced block',
    description: 'One body shared in many places',
    keywords: ['sync', 'shared', 'mirror', 'reuse'],
    schema: syncedSchema,
    template: () => ({ syncId: newSyncId() }),
    ops: { write: true, hint: 'syncId: shared body key; copies of the block stay in sync' },
    render: (props, { editable, insertAfter }) => (
      <SyncedBody host={getDefaultSyncedHost()} syncId={props.syncId} editable={editable} insertAfter={insertAfter} />
    ),
  })
  return blockPlugin(block, { extensions: [syncedOuterTracker] })
})()
