import { BLOCK_SLASH_GROUP, blockPlugin, defineBlock } from '../../editor/core'
import { insertRichTabs, richTabsPlugin, TabPanel, TabsContainer, tabsNestedExtension } from './container'
import { Tabs } from './Tabs'
import { addTab, reorderTabs, TAB_ICONS, tabsSchema, tabsTemplate, type TabItem, type TabsProps } from './model'
import './tabs.css'

/**
 * Legacy embed tabs block: preserved for 100% backwards-compatibility with existing `embedBlock(tabs)` docs.
 * New rich tabs with nested blocks are provided by `TabsContainer` / `TabPanel` alongside it in `tabsPlugin`.
 */
export const tabsBlock = defineBlock<TabsProps>({
  type: 'tabs',
  title: 'Tabs',
  description: 'Tabbed content sections',
  presentation: { feedback: 'shell' },
  keywords: ['tabs', 'sections', 'switcher'],
  schema: tabsSchema,
  template: tabsTemplate,
  ops: {
    write: true,
    hint: 'tabs: array of { id, title, body, icon? }',
    brief: (props) =>
      `${props.tabs.length} tab(s): ${props.tabs
        .map((t) => t.title)
        .join(', ')
        .slice(0, 60)}`,
  },
  render: (props, { editable, update }) => (
    <Tabs tabs={props.tabs} onEdit={editable ? (next) => update({ tabs: [...next] }) : undefined} />
  ),
})

export const tabsPlugin = blockPlugin(tabsBlock, {
  extensions: [TabsContainer, TabPanel, tabsNestedExtension],
  slashItems: [
    {
      id: 'tabs:rich-insert',
      group: BLOCK_SLASH_GROUP,
      title: 'Rich tabs',
      description: 'Tabbed panels holding nested blocks',
      keywords: ['tabs', 'panels', 'sections', 'rich'],
      run: (editor) => {
        insertRichTabs.run(editor)
      },
    },
  ],
})

export {
  addTab,
  insertRichTabs,
  reorderTabs,
  richTabsPlugin,
  TAB_ICONS,
  TabPanel,
  Tabs,
  TabsContainer,
  tabsNestedExtension,
  tabsSchema,
  tabsTemplate,
  type TabItem,
  type TabsProps,
}
