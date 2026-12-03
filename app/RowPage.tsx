import { useEffect, useState } from 'react'
import type { JSONContent } from '@tiptap/core'
import { composePlugins, PageEditor, usePageController } from '../src/editor/core'
import { demoSettings, loadDemoPage, MissingPageError } from './demoSession'
import { pagePlugins } from './plugins'

const registry = composePlugins(pagePlugins)
const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] }

function Editor({ rowId, content }: { readonly rowId: string; readonly content: JSONContent }) {
  const page = usePageController({ registry, initialContent: content, documentId: rowId, settings: demoSettings })
  return <PageEditor page={page} />
}

/** The body of a database row: a page saved under the row's id, the same way every other page is. */
export function RowPage({ rowId }: { readonly rowId: string }) {
  const [content, setContent] = useState<JSONContent | 'error' | null>(null)
  useEffect(() => {
    let alive = true
    loadDemoPage(rowId).then(
      (loaded) => {
        if (alive) setContent(loaded.content ?? EMPTY_DOC)
      },
      (error: unknown) => {
        // A row that never had a body opens empty. Any other failure must not open an editable page that would overwrite it.
        if (alive) setContent(error instanceof MissingPageError ? EMPTY_DOC : 'error')
      },
    )
    return () => {
      alive = false
    }
  }, [rowId])
  if (content === null) return <p className="page-db__muted">Loading…</p>
  if (content === 'error') return <p role="alert">The page body could not be read, so it was not opened.</p>
  return <Editor rowId={rowId} content={content} />
}
