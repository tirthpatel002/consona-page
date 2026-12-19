import { containerPlugin, pageTitlePlugin, type JsonObject, type PagePlugin } from '../src/editor/core'
import {
  breadcrumbPlugin,
  calloutContainer,
  calloutPlugin,
  toggleContainer,
  cardPlugin,
  customBlockPlugin,
  embedPlugin,
  databasePlugin,
  linkedDatabasePlugin,
  equationPlugin,
  inlineEquationPlugin,
  mermaidPlugin,
  setTemplateButtonPageHost,
  tablePlugin,
  tabsPlugin,
  tocPlugin,
  togglePlugin,
} from '../src/blocks'
import { setBreadcrumbHost } from '../src/blocks/breadcrumb'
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
import { blockActionsPlugin, setBlockActionsHost } from '../src/plugins/block-actions'
import { mentionsPlugin, setMentionsHost } from '../src/plugins/mentions'
import { jsonViewPlugin } from '../src/plugins/json-view'
import { propsEditorPlugin } from '../src/plugins/props-editor'
import { formattingPlugin } from '../src/plugins/formatting'
import { columnsPlugin } from '../src/plugins/columns'
import { exportPlugin } from '../src/plugins/export'
import { createMediaPlugin, inlineStoredFiles } from '../src/plugins/media'
import { setExportHost } from '../src/plugins/export/host'
import { showExportOmitted } from './exportOmitted'
import { showToast } from './toast'
import { listsPlugin } from '../src/plugins/lists'
import { textPlugin } from '../src/plugins/text'

const DEMO_PEOPLE = [
  { id: 'person-maya', name: 'Maya Chen', subtitle: 'Design lead' },
  { id: 'person-dev', name: 'Dev Patel', subtitle: 'Engineering' },
  { id: 'person-alex', name: 'Alex Rivera', subtitle: 'Product' },
  { id: 'person-sam', name: 'Samira Okafor', subtitle: 'Operations' },
] as const

setExportHost({
  prepare: (doc) => inlineStoredFiles(doc, demoBlobs),
  onOmitted: showExportOmitted,
})

setBreadcrumbHost({
  registry: demoRegistry,
  getCurrentPageId,
  onNavigate: openPageById,
})

setTemplateButtonPageHost({
  openPage: openPageById,
})

setMentionsHost({
  pageRegistry: demoRegistry,
  getPeople: () => DEMO_PEOPLE,
  onOpenPage: openPageById,
  onCreatePage: async (title) => {
    const id = await pageBlockActions.createPage(getCurrentPageId())
    if (!id) return null
    if (title) await pageBlockActions.rename(id, title)
    return { id, title: title || 'Untitled' }
  },
})

setBlockActionsHost({
  onNotify: (message, tone) => showToast(message, tone ? { tone } : undefined),
  getCurrentPageId,
  turnIntoPage: async ({ title, content, parentPageId }) => {
    const id = await pageBlockActions.createPage(parentPageId)
    if (!id) return null
    if (title) await pageBlockActions.rename(id, title)
    await demoPages.put(id, content as unknown as JsonObject)
    return id
  },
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
  mentionsPlugin,
  commentsPlugin,
  createPersistencePlugin(demoSessionFor),
  breadcrumbPlugin,
  containerPlugin(calloutContainer),
  containerPlugin(toggleContainer),
  // Legacy callout/toggle plugins keep `legacy: true` so they never duplicate container slash items while opening saved docs.
  calloutPlugin,
  equationPlugin,
  inlineEquationPlugin,
  mermaidPlugin,
  tabsPlugin,
  tocPlugin,
  togglePlugin,
  cardPlugin,
  customBlockPlugin,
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
