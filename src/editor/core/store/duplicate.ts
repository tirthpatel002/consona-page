import type { PageRegistry } from './registry'
import type { PageStore } from './types'

/**
 * Copy a page and everything under it. The copy is placed right after the original with " (copy)" on the
 * top title; children keep their titles. Page bodies are copied through the store. Returns the new top page id.
 * Databases are referenced by id inside page bodies, so a copied page points at the same database.
 */
export async function duplicatePage(
  deps: { registry: PageRegistry; pages: PageStore },
  id: string,
): Promise<string | null> {
  const { registry, pages } = deps
  const source = await registry.get(id)
  if (!source || source.trashedAt !== null) return null
  const siblings = await registry.children(source.parentId)
  const index = siblings.findIndex((s) => s.id === id) + 1
  const copyTree = async (fromId: string, parentId: string | null, title: string, at?: number): Promise<string> => {
    const from = await registry.get(fromId)
    const created = await registry.create({ parentId, title, icon: from?.icon ?? null, index: at })
    const body = await pages.get(fromId)
    if (body) await pages.put(created.id, body.doc)
    for (const child of await registry.children(fromId)) {
      await copyTree(child.id, created.id, child.title)
    }
    return created.id
  }
  return copyTree(id, source.parentId, `${source.title} (copy)`, index)
}
