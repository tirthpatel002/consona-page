import { createElement } from 'react'
import type { PagePlugin } from '../../editor/core'
import { getMentionsHost } from './host'
import { MentionMenu } from './MentionMenu'
import { createMentionNode } from './mentionNode'
import { createMentionSuggestions } from './mentionSuggestion'
import { MentionStore } from './store'
import type { MentionsHost } from './types'
import './mentions.css'

export { formatRelativeDate, parseIsoDate, suggestDateMentions, toIsoDate } from './dates'
export {
  getMentionsHost,
  listRegistryPages,
  resolveAtSuggestions,
  resolveWikiSuggestions,
  setMentionsHost,
} from './host'
export { createMentionNode, MentionNode } from './mentionNode'
export { createMentionSuggestions, mentionAllowedAt, mentionAtKey, mentionWikiKey } from './mentionSuggestion'
export { MentionMenu } from './MentionMenu'
export { insertMention } from './operations'
export { MentionStore, type MentionMenuState, type MentionTrigger } from './store'
export type {
  MentionAttrs,
  MentionKind,
  MentionPage,
  MentionPerson,
  MentionsHost,
  MentionSuggestionItem,
} from './types'

/**
 * Composable inline mentions & wiki-links plugin (`@` for People, Pages, Dates; `[[` for Pages + quick create).
 * When `host` is omitted, reads dynamically from `setMentionsHost(...)`.
 */
export function createMentionsPlugin(host?: MentionsHost): PagePlugin {
  const store = new MentionStore()
  const resolveHost = (): MentionsHost | null => host ?? getMentionsHost()
  return {
    id: 'mentions',
    extensions: [createMentionNode(resolveHost), createMentionSuggestions(store, resolveHost)],
    overlays: [{ id: 'mentions:menu', render: () => createElement(MentionMenu, { store }) }],
  }
}

/** Default mentions plugin instance; configure its providers with `setMentionsHost(...)`. */
export const mentionsPlugin: PagePlugin = createMentionsPlugin()
