import { Extension, mergeAttributes, Node, type Editor, type AnyExtension } from '@tiptap/core'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import { useEffect, useState, type ReactNode } from 'react'
import { safeParse } from 'zod/v4/core'
import type { $ZodType } from 'zod/v4/core'
import { isJsonObject, toJsonObject, type JsonObject } from '../json'
import { NESTED_BLOCKS_STORAGE } from '../gutter/blockEntries'
import { BlockErrorBoundary } from './BlockErrorBoundary'
import { BlockProblem } from './BlockProblem'
import { resolveBlockPresentation, type BlockPresentation } from './blockPresentation'
import { formatIssues } from './defineBlock'
import { insertContainerBlock } from '../operations/operations'
import type { BlockMeta, BlockPropsAction } from './types'

/**
 * A container block: a block whose content is other real blocks. Unlike `defineBlock` (an atom whose whole
 * body lives in validated props), a container owns a ProseMirror node with `content: 'block+'`, so lists,
 * media, tables and nested containers inside it are ordinary blocks with their own handles, menus and undo.
 * Only the container's own chrome (its title, its style) is props.
 */

/** Passed to `render`. `children` is the slot the container's real child blocks render into. */
export interface ContainerRenderContext<P> {
  readonly editable: boolean
  /** Replaces the container's props in one undoable transaction. Returns false (and changes nothing) if invalid. */
  readonly update: (next: P) => boolean
  /** Node-selects this container and focuses the editor. */
  readonly selectBlock: () => void
  /** The container's child blocks. Must be rendered somewhere in the returned tree. */
  readonly children: ReactNode
}

export interface ContainerBlockDefinition<P> extends BlockMeta {
  readonly presentation?: Partial<BlockPresentation>
  readonly schema: $ZodType<P>
  readonly template: () => P
  readonly render: (props: P, context: ContainerRenderContext<P>) => ReactNode
  readonly actions?: readonly BlockPropsAction<P>[]
  readonly ops?: {
    readonly write?: boolean
    readonly hint?: string
    readonly brief?: (props: P) => string
  }
}

export type ContainerParseResult =
  | { readonly ok: true; readonly props: JsonObject }
  | { readonly ok: false; readonly issues: readonly string[] }

/** Type-erased container block: registry metadata plus the ProseMirror node that carries its children. */
export interface ContainerBlock {
  readonly type: string
  /** ProseMirror node type name (`${type}Block`). Stable in stored documents. */
  readonly nodeName: string
  readonly title: string
  readonly description?: string
  readonly icon?: string
  readonly keywords?: readonly string[]
  readonly presentation: BlockPresentation
  readonly actions: readonly BlockPropsAction<JsonObject>[]
  createProps(): JsonObject
  parseProps(raw: unknown): ContainerParseResult
  /** The node extension (schema + node view). Register it in the plugin's `extensions`. */
  readonly node: AnyExtension
  /** Declares the node as a nested-block container so its children get their own gutter handles. */
  readonly nested: AnyExtension
}

const JSON_ATTR = 'props'

function parsePropsAttribute(element: HTMLElement): JsonObject {
  try {
    const value: unknown = JSON.parse(element.getAttribute('data-props') ?? '{}')
    return isJsonObject(value) ? value : {}
  } catch {
    return {}
  }
}

/** Node view: validates props, renders the container's chrome and puts the real child blocks in its slot. */
function createContainerView<P>(definition: ContainerBlockDefinition<P>, nodeName: string) {
  const { schema, render, title } = definition
  return function ContainerView({ node, editor, getPos, updateAttributes }: ReactNodeViewProps) {
    // editor.isEditable flips without a doc change, so mirror it.
    const [editable, setEditable] = useState(editor.isEditable)
    useEffect(() => {
      const sync = () => setEditable(editor.isEditable)
      editor.on('transaction', sync)
      return () => {
        editor.off('transaction', sync)
      }
    }, [editor])

    const raw = isJsonObject(node.attrs[JSON_ATTR]) ? (node.attrs[JSON_ATTR] as JsonObject) : {}
    const parsed = safeParse(schema, raw)
    const children = <NodeViewContent className="page-container__children" />
    const body = parsed.success ? (
      <BlockErrorBoundary blockType={nodeName} resetKey={JSON.stringify(raw)}>
        {render(parsed.data, {
          editable,
          update: (next) => {
            const nextParsed = safeParse(schema, next)
            if (!nextParsed.success) {
              console.warn(`[page] rejected invalid update for "${nodeName}"`, formatIssues(nextParsed.error))
              return false
            }
            updateAttributes({ [JSON_ATTR]: toJsonObject(nextParsed.data) })
            return true
          },
          selectBlock: () => {
            const pos = getPos()
            if (typeof pos === 'number') editor.chain().setNodeSelection(pos).focus().run()
          },
          children,
        })}
      </BlockErrorBoundary>
    ) : (
      <BlockProblem title={`Invalid ${title} props`} details={formatIssues(parsed.error)} />
    )
    return (
      <NodeViewWrapper>
        <div className="page-container" data-container-type={nodeName}>
          {body}
        </div>
      </NodeViewWrapper>
    )
  }
}

/**
 * Turns a container definition into a registry-ready container block. Children are real blocks: the node's
 * content is `block+`, so anything a document can hold at the top level can live inside a container.
 */
export function defineContainerBlock<P>(definition: ContainerBlockDefinition<P>): ContainerBlock {
  const { type, title, description, icon, keywords, schema, template, presentation } = definition
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(type)) {
    throw new Error(`Invalid container type "${type}": use letters, digits, "-" or "_"`)
  }
  const nodeName = `${type}Block`
  const resolvedPresentation = resolveBlockPresentation(presentation)

  const parseProps = (raw: unknown): ContainerParseResult => {
    const result = safeParse(schema, raw)
    if (!result.success) return { ok: false, issues: formatIssues(result.error) }
    return { ok: true, props: toJsonObject(result.data) }
  }

  const node = Node.create({
    name: nodeName,
    group: 'block',
    // A container always holds at least one block, so an empty one still has a caret target.
    content: 'block+',
    defining: true,
    isolating: true,
    addAttributes() {
      return {
        [JSON_ATTR]: {
          default: {},
          parseHTML: parsePropsAttribute,
          renderHTML: (attrs: Record<string, unknown>) => ({ 'data-props': JSON.stringify(attrs[JSON_ATTR] ?? {}) }),
        },
      }
    },
    parseHTML: () => [{ tag: `div[data-container-block="${type}"]` }],
    renderHTML: ({ HTMLAttributes }) => [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-container-block': type }),
      0,
    ],
    addNodeView() {
      return ReactNodeViewRenderer(createContainerView(definition, nodeName), {
        className: 'page-block',
        attrs: () => ({ 'data-block-feedback': resolvedPresentation.feedback }),
        // Chrome (the chevron, a title field) owns its events; the children slot stays ProseMirror's.
        stopEvent: ({ event }) => {
          const target = event.target
          return target instanceof Element && target.closest('[data-block-ui]') !== null
        },
      })
    },
  })

  const nested = Extension.create({
    name: `${NESTED_BLOCKS_STORAGE}:${type}`,
    addStorage() {
      return { containers: [nodeName] }
    },
  })

  return {
    type,
    nodeName,
    title,
    ...(description !== undefined ? { description } : {}),
    ...(icon !== undefined ? { icon } : {}),
    ...(keywords !== undefined ? { keywords } : {}),
    presentation: resolvedPresentation,
    actions: (definition.actions ?? []) as unknown as readonly BlockPropsAction<JsonObject>[],
    createProps: () => toJsonObject(template() as P),
    parseProps,
    node,
    nested,
  }
}

/** Inserts an empty container at the selection, with one empty paragraph as its first child. */
export function insertContainer(editor: Editor, block: ContainerBlock): boolean {
  return insertContainerBlock.run(editor, block.nodeName, block.createProps())
}
