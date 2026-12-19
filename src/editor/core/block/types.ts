import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import type { ReactNode } from 'react'
import type { $ZodType } from 'zod/v4/core'
import type { JsonObject } from '../json'
import type { BlockPresentation } from './blockPresentation'

/** Descriptive metadata shown in menus. `type` is the stable id persisted in documents. */
export interface BlockMeta {
  readonly type: string
  readonly title: string
  readonly description?: string
  readonly icon?: string
  readonly keywords?: readonly string[]
  /**
   * Kept only so documents saved before this block changed shape still open. Legacy blocks render and
   * validate as before but are never offered in a menu (slash, insert, turn into).
   */
  readonly legacy?: boolean
}

/** A pure props transformation offered in the block's menu (e.g. "Stacked bars"). */
export interface BlockPropsAction<P> {
  readonly id: string
  readonly label: string | ((props: P) => string)
  readonly apply: (props: P) => P
  /**
   * A visual variant (callout style, and similar). Several style actions on one block collapse into
   * one "Styles" flyout; a single one stays a normal menu row.
   */
  readonly style?: boolean
}

/** Passed to `render`: lets interactive blocks (e.g. inline table editing) write back safely. */
export interface BlockRenderContext<P> {
  /** False when the editor is read-only; blocks should then render without editing affordances. */
  readonly editable: boolean
  /** Replaces the block's props in one undoable transaction. Returns false (and changes nothing) if invalid. */
  readonly update: (next: P) => boolean
  /** Node-selects this block and focuses the editor (e.g. after inline editing, so ⌘Z works). */
  readonly selectBlock: () => void
  /** Headings in the document, when the host editor can provide them (for a table of contents block). */
  readonly docHeadings?: () => readonly DocHeading[]
  /** Subscribes to document changes; returns an unsubscribe. */
  readonly onDocChange?: (listener: () => void) => () => void
  /** Inserts top-level nodes right after this block (for a template button block). False when it could not. */
  readonly insertAfter?: (nodes: readonly JsonObject[]) => boolean
}

/**
 * Typed authoring contract for a block. `P` never escapes: `defineBlock` erases it
 * into a `BlockModule` whose boundaries are `unknown` in / `JsonObject` out.
 */
export interface BlockDefinition<P> extends BlockMeta {
  /** Editor chrome for hover / selection (default: inset on the embed body). */
  readonly presentation?: Partial<BlockPresentation>
  /**
   * Runtime validation of persisted props (any Zod 4 schema: classic or `zod/mini`).
   * Object schemas strip unknown keys.
   */
  readonly schema: $ZodType<P>
  /** Default props for a freshly inserted block. Must satisfy `schema`. */
  readonly template: () => P
  /** Render validated props (any React component). */
  readonly render: (props: P, context: BlockRenderContext<P>) => ReactNode
  readonly actions?: readonly BlockPropsAction<P>[]
  /**
   * Agent/program ops for this block. Catalog (`caps`) and compact briefs derive from here + `schema`.
   * Default: not writable by agents until `ops.write` is set.
   */
  readonly ops?: {
    /** Allow `embed` / `set` steps for this type. */
    readonly write?: boolean
    /** Short hint for models (prop guidance). */
    readonly hint?: string
    /** One-line summary for compact / caps (token-cheap). */
    readonly brief?: (props: P) => string
  }
}

/** What the node view provides to a validated block (type-erased side of BlockRenderContext). */
export interface BlockHost {
  readonly editable: boolean
  readonly updateProps: (props: JsonObject) => void
  readonly selectBlock: () => void
  /** Headings in the document, when the host editor can provide them (for a table of contents block). */
  readonly docHeadings?: () => readonly DocHeading[]
  /** Subscribes to document changes; returns an unsubscribe. */
  readonly onDocChange?: (listener: () => void) => () => void
  /** Inserts top-level nodes right after this block (for a template button block). False when it could not. */
  readonly insertAfter?: (nodes: readonly JsonObject[]) => boolean
}

export interface DocHeading {
  readonly level: number
  readonly text: string
  /** The heading block's id, so an outline entry can link to it. */
  readonly id?: string
}

export type BlockValidation =
  | { readonly ok: true; readonly render: (host: BlockHost) => ReactNode }
  | { readonly ok: false; readonly issues: readonly string[] }

export interface ResolvedPropsAction {
  readonly id: string
  readonly label: string
  /** Returns the next props for the block. */
  readonly apply: () => JsonObject
  /** See `BlockPropsAction.style`. */
  readonly style?: boolean
}

export type ParsePropsResult =
  { readonly ok: true; readonly props: JsonObject } | { readonly ok: false; readonly issues: readonly string[] }

/** Type-erased, registry-ready block. Produced by `defineBlock`. */
export interface BlockModule extends BlockMeta {
  readonly presentation: BlockPresentation
  /** Agent write + brief; always present (write defaults false). */
  readonly ops: {
    readonly write: boolean
    readonly hint?: string
    brief(props: JsonObject): string
  }
  createProps(): JsonObject
  /** Zod → JSON Schema for `caps()` (single source of truth with the UI schema). */
  propsJsonSchema(): JsonObject
  parseProps(rawProps: unknown): ParsePropsResult
  validate(rawProps: unknown): BlockValidation
  actionsFor(rawProps: unknown): readonly ResolvedPropsAction[]
}

/** A top-level block of the document, as seen by the block (handle) menu. Any node type, not just embeds. */
export interface BlockTarget {
  /** Document position of the block node. */
  readonly pos: number
  readonly node: PMNode
  /** ProseMirror node type name, e.g. `paragraph`, `table`, `embedBlock`. */
  readonly nodeType: string
  /** Type name of the node that contains the block (e.g. `bulletList` for a list item). */
  readonly parentType?: string
  /** Registered block type for embedded blocks (`embedBlock` attrs.blockType); otherwise `nodeType`. */
  readonly blockType: string
  /** True for registry blocks rendered through the embed node (they have validated `props`). */
  readonly isEmbed: boolean
  /** Embedded block props (`{}` for other nodes). */
  readonly props: JsonObject
}

export interface BlockActionContext extends BlockTarget {
  readonly editor: Editor
  /** Opens a registered panel (e.g. the props editor). */
  readonly openPanel: (panelId: string) => void
}

export interface BlockActionSwatch {
  readonly kind: 'fg' | 'bg'
  /** Palette token name (e.g. 'blue') or null for default/reset. */
  readonly color: string | null
}

/**
 * An action in the block menu (opened from the drag handle of any top-level block),
 * e.g. duplicate / delete / turn into. `section` groups actions under a label.
 */
export interface BlockAction {
  readonly id: string
  readonly label: string
  readonly danger?: boolean
  readonly section?: string
  /** Optional keyboard shortcut hint shown right-aligned in the handle menu (e.g. "⌘D"). */
  readonly shortcut?: string
  /** Extra search terms matched by the handle menu quick-filter input. */
  readonly keywords?: readonly string[]
  /** Optional color swatch indicator (used by the block Color submenu). */
  readonly swatch?: BlockActionSwatch
  /**
   * A visual variant (list marker, card tone, alignment, and similar). Several style actions on one
   * block collapse into one "Styles" flyout; a single one stays a normal menu row.
   */
  readonly style?: boolean
  readonly appliesTo?: (target: BlockTarget) => boolean
  readonly run: (context: BlockActionContext) => void
}
