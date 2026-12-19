import * as z from 'zod/mini'
import type { BlockPropsAction } from '../../editor/core'

export const CALLOUT_VARIANTS = ['info', 'success', 'warning', 'danger', 'neutral'] as const
export type CalloutVariant = (typeof CALLOUT_VARIANTS)[number]

/** Persisted props. Unknown keys are stripped; `variant` defaults to `info`; `title` is optional. */
export const calloutSchema = z.object({
  variant: z._default(z.enum(CALLOUT_VARIANTS), 'info'),
  title: z.optional(z.string()),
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

/** Container callout: the note itself is real child blocks; only the variant and the title are props. */
export const calloutContainerSchema = z.object({
  variant: z._default(z.enum(CALLOUT_VARIANTS), 'info'),
  title: z.optional(z.string()),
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
