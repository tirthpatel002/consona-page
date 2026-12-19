// Block plugins. Each folder is self-contained.
// - `callout`: example embed block — a plain React component bound with defineBlock (model.ts: schema,
//   template, actions — pure; Callout.tsx: the component; index.tsx: binding + plugin).
// - `table`: editor-native node (Tiptap table extensions) styled with the editor tokens.
export { breadcrumbPlugin } from './breadcrumb'
export { calloutPlugin } from './callout'
export { tocPlugin, collectDocHeadings } from './toc'
export {
  templateButtonPlugin,
  setTemplateButtonPageHost,
  TemplateButtonPageHostProvider,
  type TemplateButtonPageHost,
} from './template-button'
export { databasePlugin } from './database'
export { linkedDatabasePlugin } from './database/linked'
export { equationPlugin, inlineEquationPlugin, InlineEquation } from './equation'
export { mermaidPlugin } from './mermaid'
export { cardPlugin } from './card'
export {
  tablePlugin,
  extractTableDatabaseData,
  registerTableConvertToDatabase,
  registerTableDatabaseHost,
} from './table'
export { tabsPlugin, richTabsPlugin, TabsContainer, TabPanel, insertRichTabs } from './tabs'
export {
  syncedBlockPlugin,
  createSyncedPlugin,
  syncedKey,
  registerSyncedExtensions,
  setDefaultSyncedHost,
  createSyncedReference,
  type SyncedHost,
} from './synced'
export {
  customBlockPlugin,
  createCustomBlockPlugin,
  CustomBlock,
  CustomBlockNode,
  CustomBlockHostProvider,
  registerCustomBlockRenderer,
  unregisterCustomBlockRenderer,
  getCustomBlockRenderer,
  listCustomBlockRenderers,
  clearCustomBlockRenderers,
  type CustomBlockHost,
  type CustomBlockProps,
  type CustomBlockRenderer,
  type CustomBlockRendererProps,
} from './custom'
export { togglePlugin, insertToggleFromSelection, setToggleHeadingOnEmbed } from './toggle'
export { toggleContainer } from './toggle/container'
export { calloutContainer } from './callout/container'
export { createPageBlockPlugin } from './page/plugin'
export { embedPlugin } from './embed/plugin'
export {
  DatabaseView,
  DatabaseHostProvider,
  setDefaultDatabaseHost,
  useDatabase,
  useDatabaseHost,
  type DatabaseHost,
  type DatabaseHandle,
  type TimelineSlotProps,
} from '../database/ui'
export { createInterfaceGanttRenderer, type InterfaceGanttOptions } from '../database/ui/interfaceGanttSlot'
