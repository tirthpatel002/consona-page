import type { PagePlugin } from '../plugin/types'
import { PageDocument, PageTitle } from './pageTitle'

/** Registers the page title as a document role: its node, the document's content expression, and the repair. */
export const pageTitlePlugin: PagePlugin = {
  id: 'pageTitle',
  extensions: [PageTitle, PageDocument],
}

export { PAGE_TITLE_NODE, PageDocument, PageTitle } from './pageTitle'
