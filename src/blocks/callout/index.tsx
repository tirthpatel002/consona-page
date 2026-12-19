import { blockPlugin, defineBlock } from '../../editor/core'
import { Callout } from './Callout'
import { calloutActions, calloutSchema, calloutTemplate, type CalloutProps } from './model'
import './callout.css'

/**
 * Example embed block: any React component becomes a block through `defineBlock` (metadata, props schema,
 * template, optional props actions, presentation, render). Shell blocks put `page-block__shell` on the root.
 * See README "Add a block".
 */
export const calloutBlock = defineBlock<CalloutProps>({
  type: 'callout',
  title: 'Callout',
  description: 'Highlighted note',
  legacy: true,
  presentation: { feedback: 'shell' },
  keywords: ['note', 'alert', 'info', 'warning', 'tip'],
  schema: calloutSchema,
  template: calloutTemplate,
  actions: calloutActions,
  ops: {
    write: true,
    hint: 'variant: info|success|warning|danger|neutral; optional title; body required',
    brief: (props) => `${props.title ?? 'Callout'} — ${props.variant}`,
  },
  render: (props, { editable, update }) => (
    <Callout
      variant={props.variant}
      title={props.title}
      icon={props.icon}
      body={props.body}
      onEdit={
        editable
          ? (field, next) =>
              field === 'title'
                ? update({ ...props, title: next === '' ? undefined : next })
                : update({ ...props, body: next })
          : undefined
      }
      onUpdateMeta={
        editable
          ? (patch) =>
              update({
                ...props,
                ...(patch.variant !== undefined ? { variant: patch.variant } : {}),
                ...('icon' in patch ? { icon: patch.icon } : {}),
              })
          : undefined
      }
    />
  ),
})

/** Legacy shape: a callout whose body was one text prop. Only opens documents saved before containers. */
export const calloutPlugin = blockPlugin(calloutBlock)
