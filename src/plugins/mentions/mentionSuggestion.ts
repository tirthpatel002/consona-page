import { Extension, type Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion from '@tiptap/suggestion'
import { resolveAtSuggestions, resolveWikiSuggestions } from './host'
import { insertMention } from './operations'
import type { MentionStore, MentionTrigger } from './store'
import type { MentionSuggestionItem, MentionsHost } from './types'

export const mentionAtKey = new PluginKey('mentionAtSuggestion')
export const mentionWikiKey = new PluginKey('mentionWikiSuggestion')

/**
 * Checks whether a mention trigger at `from` is allowed:
 * - Never inside a code block.
 * - For `@`, only at block start or after whitespace (never mid-word like `alice@example.com`).
 * - For `[[`, stop once a closing `]` is typed.
 */
export function mentionAllowedAt(doc: PMNode, from: number, to: number, trigger: MentionTrigger): boolean {
  const $from = doc.resolve(from)
  if ($from.parent.type.name === 'codeBlock') return false
  if (trigger === '@') {
    const before = doc.textBetween($from.start(), from, '\n', '\n')
    return before.length === 0 || /\s$/.test(before)
  }
  const typed = doc.textBetween(from, to, '\n', '\n')
  return !typed.includes(']')
}

function executeMentionChoice(
  editor: Editor,
  range: { readonly from: number; readonly to: number },
  item: MentionSuggestionItem,
  getHost: () => MentionsHost | null,
): void {
  if (item.type === 'mention') {
    insertMention.run(editor, range, {
      kind: item.kind,
      id: item.id,
      label: item.label,
      ...(item.date ? { date: item.date } : {}),
    })
    return
  }
  const host = getHost()
  if (!host?.onCreatePage) return
  void host.onCreatePage(item.title).then((created) => {
    if (!created || editor.isDestroyed) return
    const clampedTo = Math.min(range.to, editor.state.doc.content.size)
    const clampedFrom = Math.min(range.from, clampedTo)
    insertMention.run(
      editor,
      { from: clampedFrom, to: clampedTo },
      {
        kind: 'page',
        id: created.id,
        label: created.title || item.title,
      },
    )
  })
}

/** Creates the `@` (people, pages, dates) and `[[` (wiki page link + create page) suggestion extension. */
export function createMentionSuggestions(store: MentionStore, getHost: () => MentionsHost | null) {
  return Extension.create({
    name: 'mentionSuggestions',
    addProseMirrorPlugins() {
      const renderFor = (trigger: MentionTrigger) => () => {
        const sync = (
          items: readonly MentionSuggestionItem[],
          rect: DOMRect | null,
          command: (item: MentionSuggestionItem) => void,
        ) => {
          if (items.length > 0) store.show(trigger, items, rect, command)
          else store.close()
        }
        return {
          onStart: (props: {
            items: MentionSuggestionItem[]
            clientRect?: (() => DOMRect | null) | null
            command: (item: MentionSuggestionItem) => void
          }) => sync(props.items, props.clientRect?.() ?? null, props.command),
          onUpdate: (props: {
            items: MentionSuggestionItem[]
            clientRect?: (() => DOMRect | null) | null
            command: (item: MentionSuggestionItem) => void
          }) => sync(props.items, props.clientRect?.() ?? null, props.command),
          onKeyDown: ({ event }: { event: KeyboardEvent }) => store.handleKey(event),
          onExit: () => store.close(),
        }
      }

      return [
        Suggestion<MentionSuggestionItem, MentionSuggestionItem>({
          editor: this.editor,
          pluginKey: mentionAtKey,
          char: '@',
          allowSpaces: true,
          allowedPrefixes: null,
          allow: ({ state, range }) => mentionAllowedAt(state.doc, range.from, range.to, '@'),
          items: ({ query }) => resolveAtSuggestions(getHost(), query),
          command: ({ editor, range, props: item }) => executeMentionChoice(editor, range, item, getHost),
          render: renderFor('@'),
        }),
        Suggestion<MentionSuggestionItem, MentionSuggestionItem>({
          editor: this.editor,
          pluginKey: mentionWikiKey,
          char: '[[',
          allowSpaces: true,
          allowedPrefixes: null,
          allow: ({ state, range }) => mentionAllowedAt(state.doc, range.from, range.to, '[['),
          items: ({ query }) => resolveWikiSuggestions(getHost(), query),
          command: ({ editor, range, props: item }) => executeMentionChoice(editor, range, item, getHost),
          render: renderFor('[['),
        }),
      ]
    },
  })
}
