import { blockPlugin, defineBlock } from '../../editor/core'
import { EmbedBlock } from './EmbedBlock'
import { embedSchema, embedTemplate } from './model'

/**
 * An embed block: a pasted address, framed in place. The block stores the address only,
 * so nothing about the embedded page is copied into this one.
 */
export const embedBlock = defineBlock<{ url: string }>({
  type: 'embed',
  title: 'Embed',
  description: 'A page or app shown in place',
  presentation: { feedback: 'shell' },
  keywords: ['embed', 'iframe', 'link', 'app', 'map', 'video'],
  schema: embedSchema,
  template: embedTemplate,
  ops: {
    write: true,
    hint: 'url: an https address to frame',
    brief: (props) => props.url || 'Empty embed',
  },
  render: (props, context) => (
    <EmbedBlock
      url={props.url}
      editable={context.editable}
      onChange={(url) => context.update({ url })}
    />
  ),
})

export const embedPlugin = blockPlugin(embedBlock)
