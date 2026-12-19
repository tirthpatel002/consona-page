import type { PageListRegistry } from '../../editor/core'
import { suggestDateMentions } from './dates'
import type { MentionPage, MentionPerson, MentionSuggestionItem, MentionsHost } from './types'

let activeHost: MentionsHost | null = null

/** Configures the default host for `mentionsPlugin`. Returns a cleanup function restoring the previous host. */
export function setMentionsHost(host: MentionsHost | null): () => void {
  const previous = activeHost
  activeHost = host
  return () => {
    if (activeHost === host) activeHost = previous
  }
}

export function getMentionsHost(): MentionsHost | null {
  return activeHost
}

/** Collects all live (non-trashed) pages in breadth-first tree order from a `PageListRegistry`. */
export async function listRegistryPages(registry: PageListRegistry): Promise<MentionPage[]> {
  const out: MentionPage[] = []
  const queue: (string | null)[] = [null]
  const seen = new Set<string>()
  while (queue.length > 0) {
    const parentId = queue.shift() ?? null
    const children = await registry.children(parentId)
    for (const record of children) {
      if (seen.has(record.id)) continue
      seen.add(record.id)
      out.push({ id: record.id, title: record.title || 'Untitled', icon: record.icon })
      queue.push(record.id)
    }
  }
  return out
}

async function resolvePages(host: MentionsHost | null): Promise<readonly MentionPage[]> {
  if (!host) return []
  if (host.getPages) return await host.getPages()
  if (host.pageRegistry) return await listRegistryPages(host.pageRegistry)
  return []
}

async function resolvePeople(host: MentionsHost | null): Promise<readonly MentionPerson[]> {
  if (!host?.getPeople) return []
  return await host.getPeople()
}

function matchesQuery(text: string, q: string): boolean {
  if (!q) return true
  return text.toLowerCase().includes(q)
}

/** Suggestions for the `@` trigger: People, Pages, and Dates. */
export async function resolveAtSuggestions(
  host: MentionsHost | null,
  query: string,
  now: Date = new Date(),
): Promise<MentionSuggestionItem[]> {
  const q = query.trim().toLowerCase()
  const [people, pages] = await Promise.all([resolvePeople(host), resolvePages(host)])

  const personItems: MentionSuggestionItem[] = people
    .filter((person) => matchesQuery(person.name, q) || (person.subtitle ? matchesQuery(person.subtitle, q) : false))
    .slice(0, 6)
    .map((person) => ({
      type: 'mention',
      group: 'People',
      kind: 'person',
      id: person.id,
      label: person.name,
      ...(person.subtitle ? { subtitle: person.subtitle } : {}),
    }))

  const pageItems: MentionSuggestionItem[] = pages
    .filter((page) => matchesQuery(page.title, q))
    .slice(0, 6)
    .map((page) => ({
      type: 'mention',
      group: 'Pages',
      kind: 'page',
      id: page.id,
      label: page.title || 'Untitled',
      icon: page.icon ?? null,
    }))

  const dateItems = suggestDateMentions(query, now)

  return [...personItems, ...pageItems, ...dateItems]
}

/** Suggestions for the `[[` wiki-link trigger: filtered pages plus quick "Create new page" when host supports it. */
export async function resolveWikiSuggestions(
  host: MentionsHost | null,
  query: string,
): Promise<MentionSuggestionItem[]> {
  const trimmed = query.trim()
  const q = trimmed.toLowerCase()
  const pages = await resolvePages(host)
  const pageItems: MentionSuggestionItem[] = pages
    .filter((page) => matchesQuery(page.title, q))
    .slice(0, 8)
    .map((page) => ({
      type: 'mention',
      group: 'Pages',
      kind: 'page',
      id: page.id,
      label: page.title || 'Untitled',
      icon: page.icon ?? null,
    }))

  if (host?.onCreatePage) {
    const exactExists = trimmed.length > 0 && pages.some((page) => page.title.trim().toLowerCase() === q)
    if (!exactExists) {
      const nextTitle = trimmed || 'Untitled'
      pageItems.push({
        type: 'create-page',
        group: 'Pages',
        title: nextTitle,
        label: trimmed ? `Create new page "${trimmed}"` : 'Create new page',
      })
    }
  }

  return pageItems
}
