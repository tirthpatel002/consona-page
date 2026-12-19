import { blockPlugin, defineBlock } from '../../editor/core'
import { EmbedBlock } from './EmbedBlock'
import { embedSchema, embedTemplate, type EmbedProps } from './model'

/**
 * An embed block: a pasted address, framed in place with automatic provider transforms and vertical resize.
 */
export const embedBlock = defineBlock<EmbedProps>({
  type: 'embed',
  title: 'Embed',
  description: 'A page or app shown in place',
  presentation: { feedback: 'shell' },
  keywords: ['embed', 'iframe', 'link', 'app', 'map', 'video', 'youtube', 'figma', 'loom', 'miro', 'spotify'],
  schema: embedSchema,
  template: embedTemplate,
  ops: {
    write: true,
    hint: 'url: an https address to frame; optional height (200..900 px)',
    brief: (props) => props.url || 'Empty embed',
  },
  render: (props, context) => (
    <EmbedBlock
      url={props.url}
      height={props.height}
      editable={context.editable}
      onChange={(url) => context.update({ ...props, url })}
      onResize={(height) => context.update({ ...props, height })}
    />
  ),
})

export const embedPlugin = blockPlugin(embedBlock)
