import { useEffect, useState } from 'react'
import type { JSONContent } from '@tiptap/core'
import type { PageListRegistry, PageStore } from '../src/editor/core'
import { collectPageReferenceIds } from './pageRefs'

export interface Backlink {
  readonly pageId: string
  readonly title: string
}

/**
 * Every live page whose body links to `targetId` with a page-reference block, in store order. Trashed pages
 * (directly) are left out; the list is recomputed on any page write, so adding a link shows up on its own.
 */
export async function findBacklinks(
  pages: PageStore,
  registry: PageListRegistry,
  targetId: string,
): Promise<readonly Backlink[]> {
  const summaries = await pages.list()
  const out: Backlink[] = []
  for (const summary of summaries) {
    if (summary.id === targetId) continue
    const stored = await pages.get(summary.id)
    if (!stored) continue
    if (!collectPageReferenceIds(stored.doc as JSONContent).has(targetId)) continue
    const record = await registry.get(summary.id)
    if (!record || record.trashedAt !== null) continue
    out.push({ pageId: summary.id, title: record.title || 'Untitled' })
  }
  return out
}

/** A small section under a page listing the pages that link to it. */
export function BacklinksSection({
  registry,
  pages,
  targetId,
  version,
  onOpen,
}: {
  readonly registry: PageListRegistry
  readonly pages: PageStore
  readonly targetId: string
  /** Bumps when the open page saves, so a link added to a just-edited page is counted. */
  readonly version: number
  readonly onOpen: (id: string) => void
}) {
  const [loaded, setLoaded] = useState<{ id: string; links: readonly Backlink[] } | null>(null)
  const links = loaded?.id === targetId ? loaded.links : null
  useEffect(() => {
    let cancelled = false
    let generation = 0
    const refresh = () => {
      const request = ++generation
      void findBacklinks(pages, registry, targetId).then(
        (found) => {
          if (!cancelled && request === generation) setLoaded({ id: targetId, links: found })
        },
        () => {
          if (!cancelled && request === generation) setLoaded({ id: targetId, links: [] })
        },
      )
    }
    refresh()
    const unsubscribe = pages.subscribe?.(() => refresh())
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [registry, pages, targetId, version])
  if (!links || links.length === 0) return null
  return (
    <section className="app-backlinks" aria-label="Backlinks">
      <h2 className="app-backlinks__title">Backlinks</h2>
      <ul className="app-backlinks__list">
        {links.map((link) => (
          <li key={link.pageId}>
            <button type="button" className="app-backlinks__link" onClick={() => onOpen(link.pageId)}>
              {link.title}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
