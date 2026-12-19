import * as z from 'zod/mini'
import { isJsonObject, type JsonObject } from '../../editor/core'

export const BUTTON_ICONS = ['⚡', '➕', '📝', '✅', '🚀', '🔗', '📄', '📊', '📌', '🎯', '🔔', '✨'] as const

export const BLOCK_TEMPLATE_KINDS = ['heading', 'paragraph', 'checklist', 'callout', 'divider'] as const
export type BlockTemplateKind = (typeof BLOCK_TEMPLATE_KINDS)[number]

export const BLOCK_TEMPLATE_LABELS: Record<BlockTemplateKind, string> = {
  heading: 'Heading',
  paragraph: 'Paragraph',
  checklist: 'Checklist item',
  callout: 'Callout',
  divider: 'Divider',
}

export const blockTemplateItemSchema = z.object({
  id: z.string().check(z.minLength(1)),
  kind: z.enum(BLOCK_TEMPLATE_KINDS),
  text: z.optional(z.string()),
  level: z.optional(z.union([z.literal(1), z.literal(2), z.literal(3)])),
})

export type BlockTemplateItem = z.infer<typeof blockTemplateItemSchema>

/** Strictly allows only `http:` or `https:` URLs for button Open URL steps. */
export function isSafeButtonHttpUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export const insertBlocksStepSchema = z.object({
  id: z.string().check(z.minLength(1)),
  type: z.literal('insertBlocks'),
  blocks: z.array(blockTemplateItemSchema),
})

export const openUrlStepSchema = z.object({
  id: z.string().check(z.minLength(1)),
  type: z.literal('openUrl'),
  url: z.string().check(z.maxLength(2048)),
})

export const openPageStepSchema = z.object({
  id: z.string().check(z.minLength(1)),
  type: z.literal('openPage'),
  pageId: z.string().check(z.maxLength(200)),
  pageTitle: z.optional(z.string().check(z.maxLength(200))),
})

export const addDatabaseRowStepSchema = z.object({
  id: z.string().check(z.minLength(1)),
  type: z.literal('addDatabaseRow'),
  databaseId: z.string().check(z.maxLength(200)),
  title: z.optional(z.string().check(z.maxLength(200))),
})

export const buttonStepSchema = z.discriminatedUnion('type', [
  insertBlocksStepSchema,
  openUrlStepSchema,
  openPageStepSchema,
  addDatabaseRowStepSchema,
])

export type InsertBlocksStep = z.infer<typeof insertBlocksStepSchema>
export type OpenUrlStep = z.infer<typeof openUrlStepSchema>
export type OpenPageStep = z.infer<typeof openPageStepSchema>
export type AddDatabaseRowStep = z.infer<typeof addDatabaseRowStepSchema>
export type ButtonStep = z.infer<typeof buttonStepSchema>
export type ButtonStepType = ButtonStep['type']

export const templateButtonSchema = z.object({
  label: z.string().check(z.minLength(1, 'The button needs a label')),
  icon: z.optional(z.string().check(z.maxLength(32))),
  confirmMessage: z.optional(z.string().check(z.maxLength(400))),
  /** Legacy top-level nodes inserted after this block on click (preserved for backwards compatibility). */
  content: z._default(z.array(z.custom<JsonObject>((v) => isJsonObject(v))), []),
  /** Visual multi-step workflow actions. When non-empty, steps run in order on click. */
  steps: z.optional(z.array(buttonStepSchema)),
})

export type TemplateButtonProps = z.infer<typeof templateButtonSchema>

export const newStepId = (prefix = 'step'): string =>
  `${prefix}_${typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`

export const templateButtonTemplate = (): TemplateButtonProps => ({
  label: 'Add a section',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'New section' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Write here…' }] },
  ],
})

/** Compiles one visual block template item into a ProseMirror JSON block node. */
export function compileBlockTemplateItem(item: BlockTemplateItem): JsonObject {
  const text = item.text ?? ''
  const textContent = text.length > 0 ? [{ type: 'text', text }] : []
  switch (item.kind) {
    case 'heading':
      return {
        type: 'heading',
        attrs: { level: item.level ?? 2 },
        ...(textContent.length > 0 ? { content: textContent } : {}),
      }
    case 'paragraph':
      return {
        type: 'paragraph',
        ...(textContent.length > 0 ? { content: textContent } : {}),
      }
    case 'checklist':
      return {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: false },
            content: [
              {
                type: 'paragraph',
                ...(textContent.length > 0 ? { content: textContent } : {}),
              },
            ],
          },
        ],
      }
    case 'callout':
      return {
        type: 'calloutBlock',
        attrs: { props: { variant: 'info', title: text || 'Note' } },
        content: [{ type: 'paragraph' }],
      }
    case 'divider':
      return { type: 'horizontalRule' }
  }
}

export function compileInsertBlocksStep(step: InsertBlocksStep): JsonObject[] {
  return step.blocks.map(compileBlockTemplateItem)
}

export function createDefaultStep(type: ButtonStepType): ButtonStep {
  const id = newStepId(type)
  switch (type) {
    case 'insertBlocks':
      return {
        id,
        type: 'insertBlocks',
        blocks: [
          { id: newStepId('blk'), kind: 'heading', level: 2, text: 'New section' },
          { id: newStepId('blk'), kind: 'paragraph', text: '' },
        ],
      }
    case 'openUrl':
      return { id, type: 'openUrl', url: 'https://' }
    case 'openPage':
      return { id, type: 'openPage', pageId: '' }
    case 'addDatabaseRow':
      return { id, type: 'addDatabaseRow', databaseId: '', title: '' }
  }
}

export function reorderSteps<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) {
    return [...items]
  }
  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  if (moved !== undefined) next.splice(toIndex, 0, moved)
  return next
}

export function hasExecutableActions(props: TemplateButtonProps): boolean {
  if (props.steps && props.steps.length > 0) return true
  return props.content.length > 0
}
