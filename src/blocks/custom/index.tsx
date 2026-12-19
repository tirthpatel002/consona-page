import { mergeAttributes, Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import { useEffect, useState } from 'react'
import { BLOCK_SLASH_GROUP, isJsonObject, toJsonObject, type JsonObject, type PagePlugin } from '../../editor/core'
import { CustomBlock } from './CustomBlock'
import {
  clearCustomBlockRenderers,
  CustomBlockHostProvider,
  getCustomBlockRenderer,
  listCustomBlockRenderers,
  registerCustomBlockRenderer,
  unregisterCustomBlockRenderer,
  useCustomBlockHost,
  type CustomBlockHost,
  type CustomBlockRenderer,
  type CustomBlockRendererProps,
} from './host'
import {
  clampCustomBlockHeight,
  CUSTOM_BLOCK_MAX_HEIGHT,
  CUSTOM_BLOCK_MIN_HEIGHT,
  customBlockSchema,
  customBlockTemplate,
  type CustomBlockProps,
} from './model'
import './custom.css'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    customBlock: {
      /** Inserts a custom block slot node with the given kind, optional title, config, and height. */
      insertCustomBlock: (attrs: Partial<CustomBlockProps> & { readonly kind: string }) => ReturnType
    }
  }
}

function parseConfigAttr(element: HTMLElement): JsonObject {
  try {
    const parsed: unknown = JSON.parse(element.getAttribute('data-config') ?? '{}')
    return isJsonObject(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function parseHeightAttr(element: HTMLElement): number | undefined {
  const raw = element.getAttribute('data-height')
  if (!raw) return undefined
  const num = Number(raw)
  return Number.isFinite(num) ? clampCustomBlockHeight(num) : undefined
}

function createCustomBlockNodeView(explicitHost?: CustomBlockHost) {
  return function CustomBlockNodeView({ node, editor, updateAttributes }: ReactNodeViewProps) {
    const [editable, setEditable] = useState(editor.isEditable)
    useEffect(() => {
      const sync = () => setEditable(editor.isEditable)
      editor.on('transaction', sync)
      editor.on('update', sync)
      return () => {
        editor.off('transaction', sync)
        editor.off('update', sync)
      }
    }, [editor])

    const kind = typeof node.attrs.kind === 'string' ? node.attrs.kind : ''
    const title = typeof node.attrs.title === 'string' && node.attrs.title.length > 0 ? node.attrs.title : undefined
    const config = isJsonObject(node.attrs.config) ? (node.attrs.config as JsonObject) : {}
    const height = typeof node.attrs.height === 'number' ? node.attrs.height : undefined

    return (
      <NodeViewWrapper>
        <div className="page-block__body" contentEditable={false} data-block-ui="">
          <CustomBlock
            kind={kind}
            title={title}
            config={config}
            height={height}
            editable={editable}
            host={explicitHost}
            onUpdate={(next) => {
              updateAttributes({
                kind: next.kind,
                title: next.title ?? null,
                config: toJsonObject(next.config),
                height: next.height ?? null,
              })
              return true
            }}
          />
        </div>
      </NodeViewWrapper>
    )
  }
}

export function createCustomBlockNode(host?: CustomBlockHost) {
  return Node.create({
    name: 'customBlock',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,

    addAttributes() {
      return {
        kind: {
          default: 'widget',
          parseHTML: (element: HTMLElement) => element.getAttribute('data-kind') ?? 'widget',
          renderHTML: (attrs: Record<string, unknown>) => ({ 'data-kind': String(attrs.kind ?? 'widget') }),
        },
        title: {
          default: null,
          parseHTML: (element: HTMLElement) => element.getAttribute('data-title') ?? null,
          renderHTML: (attrs: Record<string, unknown>) =>
            typeof attrs.title === 'string' && attrs.title.length > 0 ? { 'data-title': attrs.title } : {},
        },
        config: {
          default: {},
          parseHTML: parseConfigAttr,
          renderHTML: (attrs: Record<string, unknown>) => ({
            'data-config': JSON.stringify(isJsonObject(attrs.config) ? attrs.config : {}),
          }),
        },
        height: {
          default: null,
          parseHTML: parseHeightAttr,
          renderHTML: (attrs: Record<string, unknown>) =>
            typeof attrs.height === 'number' && Number.isFinite(attrs.height)
              ? { 'data-height': String(clampCustomBlockHeight(attrs.height)) }
              : {},
        },
      }
    },

    parseHTML() {
      return [{ tag: 'div[data-type="custom-block"]' }]
    },

    renderHTML({ HTMLAttributes }) {
      return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'custom-block' })]
    },

    addCommands() {
      return {
        insertCustomBlock:
          (attrs) =>
          ({ commands }) =>
            commands.insertContent({
              type: this.name,
              attrs: {
                kind: attrs.kind,
                title: attrs.title ?? null,
                config: attrs.config ?? {},
                height: attrs.height ?? null,
              },
            }),
      }
    },

    addNodeView() {
      return ReactNodeViewRenderer(createCustomBlockNodeView(host), {
        className: 'page-block',
        attrs: () => ({ 'data-block-feedback': 'shell' }),
        stopEvent: ({ event }) => {
          const target = event.target
          return target instanceof Element && target.closest('[data-block-ui]') !== null
        },
      })
    },
  })
}

export const CustomBlockNode = createCustomBlockNode()

export function createCustomBlockPlugin(host?: CustomBlockHost): PagePlugin {
  const node = host ? createCustomBlockNode(host) : CustomBlockNode
  return {
    id: 'custom-block',
    extensions: [node],
    slashItems: [
      {
        id: 'custom-block:insert',
        group: BLOCK_SLASH_GROUP,
        title: 'Custom block',
        description: 'Host-registered interactive widget or surface',
        keywords: ['custom', 'widget', 'surface', 'plugin', 'slot'],
        run: (editor) => {
          const firstKind = host
            ? (Object.keys(host.renderers)[0] ?? 'widget')
            : (listCustomBlockRenderers()[0] ?? 'widget')
          editor.commands.insertCustomBlock(customBlockTemplate(firstKind))
        },
      },
    ],
  }
}

export const customBlockPlugin: PagePlugin = createCustomBlockPlugin()

export {
  clampCustomBlockHeight,
  clearCustomBlockRenderers,
  CUSTOM_BLOCK_MAX_HEIGHT,
  CUSTOM_BLOCK_MIN_HEIGHT,
  CustomBlock,
  CustomBlockHostProvider,
  customBlockSchema,
  customBlockTemplate,
  getCustomBlockRenderer,
  listCustomBlockRenderers,
  registerCustomBlockRenderer,
  unregisterCustomBlockRenderer,
  useCustomBlockHost,
  type CustomBlockHost,
  type CustomBlockProps,
  type CustomBlockRenderer,
  type CustomBlockRendererProps,
}
