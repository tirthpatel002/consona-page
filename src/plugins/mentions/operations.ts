import { defineOperation } from '../../editor/core'
import type { MentionAttrs } from './types'

/** Replaces `[from, to)` (e.g. `@query` or `[[query`) with an inline `mention` chip followed by a space. */
export const insertMention = defineOperation(
  'insertMention',
  (chain, range: { readonly from: number; readonly to: number }, attrs: MentionAttrs) =>
    chain.focus().insertContentAt(range, [
      {
        type: 'mention',
        attrs: {
          kind: attrs.kind,
          id: attrs.id,
          label: attrs.label,
          date: attrs.date ?? null,
        },
      },
      { type: 'text', text: ' ' },
    ]),
)
