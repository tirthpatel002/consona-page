import type { Editor } from '@tiptap/core'
import type { ReactNode } from 'react'

export interface SlashItem {
  readonly id: string
  readonly title: string
  readonly group: string
  readonly description?: string
  readonly keywords?: readonly string[]
  /** Optional leading icon rendered in the slash menu row. */
  readonly icon?: ReactNode
  /** Optional keyboard shortcut badge (e.g. "⌘⌥1", "```"). */
  readonly shortcut?: string
  /** Runs after the "/query" text has been removed. */
  readonly run: (editor: Editor) => void
}
