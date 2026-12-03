import { blockPlugin, defineBlock } from '../../editor/core'
import { DatabaseBlock } from './DatabaseBlock'
import { databaseBlockSchema, databaseBlockTemplate, type DatabaseBlockProps } from './model'

/** Database block: a database (table or list view) inside the page. Rows are pages; data lives in the database store. */
export const databaseBlock = defineBlock<DatabaseBlockProps>({
  type: 'database',
  title: 'Database',
  description: 'Table or list of pages with properties',
  presentation: { feedback: 'shell' },
  keywords: ['database', 'table', 'list', 'rows', 'properties', 'collection'],
  schema: databaseBlockSchema,
  template: databaseBlockTemplate,
  ops: {
    write: true,
    hint: 'databaseId: id of a database in the database store (a new id makes an empty database)',
    brief: (props) => `Database ${props.databaseId}`,
  },
  render: (props) => <DatabaseBlock databaseId={props.databaseId} />,
})

export const databasePlugin = blockPlugin(databaseBlock)
