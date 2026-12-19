import * as z from 'zod/mini'
import type { BlockPropsAction } from '../../editor/core'

export const CALLOUT_VARIANTS = [
  'info',
  'success',
  'warning',
  'danger',
  'neutral',
  'purple',
  'orange',
  'pink',
  'blue',
  'green',
  'yellow',
  'gray',
] as const
export type CalloutVariant = (typeof CALLOUT_VARIANTS)[number]

export const CALLOUT_LUCIDE_ICON_IDS = [
  'info',
  'check',
  'alert-triangle',
  'alert-circle',
  'lightbulb',
  'flame',
  'sparkles',
  'bookmark',
  'star',
  'pin',
  'rocket',
  'shield',
  'book-open',
  'help-circle',
  'zap',
  'heart',
] as const
export type CalloutLucideIconId = (typeof CALLOUT_LUCIDE_ICON_IDS)[number]

export const CALLOUT_EMOJIS = [
  '💡',
  '📌',
  '⚠️',
  '✅',
  '🔥',
  '🚀',
  '📝',
  '🎯',
  '💬',
  '⭐',
  '🔒',
  '🧪',
  '📣',
  '🎉',
  '🧠',
  '❤️',
] as const

export const CALLOUT_DEFAULT_GLYPHS: Record<CalloutVariant, string> = {
  info: 'i',
  success: '✓',
  warning: '!',
  danger: '×',
  neutral: '•',
  purple: '★',
  orange: '!',
  pink: '♥',
  blue: 'i',
  green: '✓',
  yellow: '★',
  gray: '•',
}

/** Persisted props. Unknown keys are stripped; `variant` defaults to `info`; `title` and `icon` are optional. */
export const calloutSchema = z.object({
  variant: z._default(z.enum(CALLOUT_VARIANTS), 'info'),
  title: z.optional(z.string()),
  icon: z.optional(z.string().check(z.maxLength(32))),
  /** May be empty: a note that has nothing written in it yet draws no body line rather than a prompt. */
  body: z.string(),
})

export type CalloutProps = z.infer<typeof calloutSchema>

export const calloutTemplate = (): CalloutProps => ({ variant: 'info', title: 'Note', body: '' })

/** One handle-menu action per variant ("✓" marks the current one). */
export const calloutActions: readonly BlockPropsAction<CalloutProps>[] = CALLOUT_VARIANTS.map((variant) => ({
  id: `callout:variant-${variant}`,
  style: true,
  label: (props: CalloutProps) => `${props.variant === variant ? '✓ ' : ''}Style: ${variant}`,
  apply: (props: CalloutProps) => ({ ...props, variant }),
}))

/** Container callout: the note itself is real child blocks; only the variant, optional icon and title are props. */
export const calloutContainerSchema = z.object({
  variant: z._default(z.enum(CALLOUT_VARIANTS), 'info'),
  title: z.optional(z.string()),
  icon: z.optional(z.string().check(z.maxLength(32))),
})

export type CalloutContainerProps = z.infer<typeof calloutContainerSchema>

export const calloutContainerTemplate = (): CalloutContainerProps => ({ variant: 'info', title: 'Note' })

export const calloutContainerActions: readonly BlockPropsAction<CalloutContainerProps>[] = CALLOUT_VARIANTS.map(
  (variant) => ({
    id: `callout:variant-${variant}`,
    style: true,
    label: (props: CalloutContainerProps) => `${props.variant === variant ? '✓ ' : ''}Style: ${variant}`,
    apply: (props: CalloutContainerProps) => ({ ...props, variant }),
  }),
)
