import type { PageListRegistry } from '../../editor/core'

export type MentionKind = 'person' | 'page' | 'date'

export interface MentionAttrs {
  readonly kind: MentionKind
  readonly id: string
  readonly label: string
  readonly date?: string | null
}

export interface MentionPerson {
  readonly id: string
  readonly name: string
  readonly subtitle?: string
  readonly avatar?: string
}

export interface MentionPage {
  readonly id: string
  readonly title: string
  readonly icon?: string | null
}

export type MentionSuggestionItem =
  | {
      readonly type: 'mention'
      readonly group: 'People' | 'Pages' | 'Dates'
      readonly kind: MentionKind
      readonly id: string
      readonly label: string
      readonly date?: string
      readonly subtitle?: string
      readonly icon?: string | null
    }
  | {
      readonly type: 'create-page'
      readonly group: 'Pages'
      readonly title: string
      readonly label: string
    }

export interface MentionsHost {
  /** Returns people eligible for `@` mentions. */
  readonly getPeople?: () => readonly MentionPerson[] | Promise<readonly MentionPerson[]>
  /** Returns pages eligible for `@` and `[[` page links (overrides `pageRegistry` when given). */
  readonly getPages?: () => readonly MentionPage[] | Promise<readonly MentionPage[]>
  /** Optional workspace PageListRegistry used to list live pages automatically. */
  readonly pageRegistry?: PageListRegistry
  /** Invoked when the user clicks an inline `@page` mention chip. */
  readonly onOpenPage?: (pageId: string) => void
  /** Invoked when the user selects "Create new page" in the `[[` menu. */
  readonly onCreatePage?: (title: string) => Promise<MentionPage | null>
}
