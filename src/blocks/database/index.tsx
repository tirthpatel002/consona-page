import { blockPlugin, defineBlock, type BlockPropsAction } from '../../editor/core'
import { DatabaseBlock } from './DatabaseBlock'
import { databaseBlockSchema, databaseBlockTemplate, type DatabaseBlockProps } from './model'

/** The block's own box: off it keeps the page's text column, on it runs to the page edges with the same gutter. */
const fullWidthAction: BlockPropsAction<DatabaseBlockProps> = {
  id: 'full-width',
  label: (props) => (props.fullWidth ? 'Full width on' : 'Full width'),
  apply: (props) => ({ ...props, fullWidth: !props.fullWidth }),
}

/** Database block: a database (table or list view) inside the page. Rows are pages; data lives in the database store. */
export const databaseBlock = defineBlock<DatabaseBlockProps>({
  type: 'database',
  title: 'Database',
  description: 'Table or list of pages with properties',
  presentation: { feedback: 'shell' },
  keywords: ['database', 'table', 'list', 'rows', 'properties', 'collection'],
  schema: databaseBlockSchema,
  actions: [fullWidthAction],
  template: databaseBlockTemplate,
  ops: {
    write: true,
    hint: 'databaseId: id of a database in the database store (a new id makes an empty database)',
    brief: (props) => `Database ${props.databaseId}`,
  },
  render: (props, { editable }) => (
    <DatabaseBlock databaseId={props.databaseId} fullWidth={props.fullWidth === true} readOnly={!editable} />
  ),
})

export const databasePlugin = blockPlugin(databaseBlock)
