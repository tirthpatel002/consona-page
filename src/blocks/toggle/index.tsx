import { blockPlugin, defineBlock } from '../../editor/core'
import { Toggle } from './Toggle'
import { toggleSchema, toggleTemplate, type ToggleProps } from './model'
import './toggle.css'

export const toggleBlock = defineBlock<ToggleProps>({
  type: 'toggle',
  title: 'Toggle',
  description: 'Collapsible section',
  legacy: true,
  presentation: { feedback: 'inset' },
  keywords: ['collapse', 'accordion', 'details'],
  schema: toggleSchema,
  template: toggleTemplate,
  ops: {
    write: true,
    hint: 'open boolean; level 1-6; title; body',
    brief: (props) => `${props.open ? '▾' : '▸'} ${props.title || 'Toggle'}`,
  },
  render: (props, { editable, update }) => (
    <Toggle
      open={props.open}
      level={props.level}
      title={props.title}
      body={props.body}
      onEdit={
        editable
          ? {
              toggleOpen: () => update({ ...props, open: !props.open }),
              setTitle: (next) => update({ ...props, title: next }),
              setBody: (next) => update({ ...props, body: next }),
            }
          : undefined
      }
    />
  ),
})

/** Legacy shape: a toggle whose body was one text prop. Only opens documents saved before containers. */
export const togglePlugin = blockPlugin(toggleBlock)

export { insertToggleFromSelection, setToggleHeadingOnEmbed } from './operations'
export { parseInlineRichText, stripInlineFormatting, renderInlineRichText } from './inlineTitle'
