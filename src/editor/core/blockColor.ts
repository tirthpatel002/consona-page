import { Extension, type AnyExtension } from '@tiptap/core'

/** Palette keys supported for whole-block text and background tinting (`--page-block-fg-*` / `--page-block-bg-*`). */
export const BLOCK_COLOR_NAMES = [
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
] as const

export type BlockColorName = (typeof BLOCK_COLOR_NAMES)[number]

const VALID_COLORS: ReadonlySet<string> = new Set(BLOCK_COLOR_NAMES)
const EXCLUDED = new Set(['doc', 'text', 'hardBreak'])

export const isBlockColor = (value: unknown): value is BlockColorName =>
  typeof value === 'string' && VALID_COLORS.has(value)

export interface BlockColorOption {
  readonly id: BlockColorName | null
  readonly label: string
}

export const BLOCK_COLOR_OPTIONS: readonly BlockColorOption[] = [
  { id: null, label: 'Default' },
  { id: 'gray', label: 'Gray' },
  { id: 'brown', label: 'Brown' },
  { id: 'orange', label: 'Orange' },
  { id: 'yellow', label: 'Yellow' },
  { id: 'green', label: 'Green' },
  { id: 'blue', label: 'Blue' },
  { id: 'purple', label: 'Purple' },
  { id: 'pink', label: 'Pink' },
  { id: 'red', label: 'Red' },
]

/**
 * Global block styling attributes (`blockTextColor`, `blockBackgroundColor`) applied to every non-inline block node.
 * Renders semantic CSS classes (`page-block-fg-<color>`, `page-block-bg-<color>`) backed by theme tokens so light and
 * dark mode stay legible and whole blocks or multi-block selections can be tinted cleanly.
 */
export const blockColorExtension: AnyExtension = Extension.create({
  name: 'blockColor',

  addGlobalAttributes() {
    const types = (
      this as unknown as { extensions: readonly { type: string; name: string; config?: { inline?: unknown } }[] }
    ).extensions
      .filter((ext) => ext.type === 'node' && !EXCLUDED.has(ext.name) && !ext.config?.inline)
      .map((ext) => ext.name)

    return [
      {
        types,
        attributes: {
          blockTextColor: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute('data-block-fg')
              return isBlockColor(value) ? value : null
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const color = attributes.blockTextColor
              return isBlockColor(color) ? { 'data-block-fg': color, class: `page-block-fg-${color}` } : {}
            },
          },
          blockBackgroundColor: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute('data-block-bg')
              return isBlockColor(value) ? value : null
            },
            renderHTML: (attributes: Record<string, unknown>) => {
              const color = attributes.blockBackgroundColor
              return isBlockColor(color) ? { 'data-block-bg': color, class: `page-block-bg-${color}` } : {}
            },
          },
        },
      },
    ]
  },
})
