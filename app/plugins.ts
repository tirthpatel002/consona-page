import { containerPlugin, pageTitlePlugin, type PagePlugin } from '../src/editor/core'
import {
  breadcrumbPlugin,
  calloutContainer,
  calloutPlugin,
  toggleContainer,
  cardPlugin,
  embedPlugin,
  databasePlugin,
  linkedDatabasePlugin,
  equationPlugin,
  mermaidPlugin,
  tablePlugin,
  tabsPlugin,
  tocPlugin,
  togglePlugin,
} from '../src/blocks'
import { blockSelectionPlugin } from '../src/plugins/block-selection'
import { commentsPlugin } from '../src/plugins/comments'
import { createPersistencePlugin } from '../src/plugins/persistence'
import { demoBlobs, demoPages, demoRegistry, demoSessionFor, getCurrentPageId } from './demoSession'
import { openPageById } from './navigation'
import { createPagePreviewPlugin } from '../src/blocks/page-preview/plugin'
import { createPageBlockPlugin } from '../src/blocks/page/plugin'
import { pageBlockActions } from './pageHost'
import { createSyncedPlugin } from '../src/blocks/synced'
import { templateButtonPlugin } from '../src/blocks/template-button'
import { emojiPlugin } from '../src/plugins/emoji'
import { blockActionsPlugin } from '../src/plugins/block-actions'
import { jsonViewPlugin } from '../src/plugins/json-view'
import { propsEditorPlugin } from '../src/plugins/props-editor'
import { formattingPlugin } from '../src/plugins/formatting'
import { columnsPlugin } from '../src/plugins/columns'
import { exportPlugin } from '../src/plugins/export'
import { createMediaPlugin, inlineStoredFiles } from '../src/plugins/media'
import { setExportHost } from '../src/plugins/export/host'
import { showExportOmitted } from './exportOmitted'
import { listsPlugin } from '../src/plugins/lists'
import { textPlugin } from '../src/plugins/text'

setExportHost({
  prepare: (doc) => inlineStoredFiles(doc, demoBlobs),
  onOmitted: showExportOmitted,
})

/** The page's plugin list. Order = toolbar / slash-menu order. Add new plugins here. */
export const pagePlugins: readonly PagePlugin[] = [
  textPlugin(),
  formattingPlugin,
  // After the text plugin: its Document node is replaced by the one that knows about the title role.
  pageTitlePlugin,
  listsPlugin,
  columnsPlugin,
  exportPlugin,
  createMediaPlugin({ blobs: demoBlobs, pageId: getCurrentPageId }),
  blockActionsPlugin,
  blockSelectionPlugin,
  emojiPlugin,
  commentsPlugin,
  createPersistencePlugin(demoSessionFor),
  breadcrumbPlugin,
  containerPlugin(calloutContainer),
  containerPlugin(toggleContainer),
  calloutPlugin,
  equationPlugin,
  mermaidPlugin,
  tabsPlugin,
  tocPlugin,
  togglePlugin,
  cardPlugin,
  embedPlugin,
  tablePlugin,
  databasePlugin,
  linkedDatabasePlugin,
  createPagePreviewPlugin({
    registry: demoRegistry,
    pages: demoPages,
    blobs: demoBlobs,
    pageId: getCurrentPageId,
    onOpen: openPageById,
  }),
  createPageBlockPlugin({
    registry: demoRegistry,
    createPage: pageBlockActions.createPage,
    rename: pageBlockActions.rename,
    pageId: getCurrentPageId,
    onOpen: openPageById,
  }),
  createSyncedPlugin({ pages: demoPages }),
  templateButtonPlugin,
  propsEditorPlugin,
  jsonViewPlugin,
]
