import { blockPlugin, defineBlock } from '../../editor/core'
import { PageBlock, type PageBlockHost } from './PageBlock'
import { pageBlockSchema, pageBlockTemplate } from './model'

/**
 * A subpage made in place. The block stores the page id; the page tree owns the title
 * and the body, so opening, renaming or moving the page never rewrites the parent body.
 */
export function createPageBlockPlugin(host: PageBlockHost) {
  const block = defineBlock<{ pageId: string }>({
    type: 'page',
    title: 'Page',
    description: 'A subpage, made right here',
    keywords: ['page', 'subpage', 'child', 'new page'],
    presentation: { feedback: 'shell' },
    schema: pageBlockSchema,
    template: pageBlockTemplate,
    render: (props, context) => (
      <PageBlock
        host={host}
        pageId={props.pageId}
        editable={context.editable}
        onPageId={(id) => context.update({ pageId: id })}
      />
    ),
  })
  return blockPlugin(block)
}
