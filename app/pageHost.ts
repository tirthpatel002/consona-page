/**
 * Where a page block reaches the page tree. The pages engine is built from the plugin list,
 * so it fills this in after it exists; nothing here imports it, which keeps the two apart.
 */
export interface PageBlockActions {
  createPage: (parentId: string | null) => Promise<string | null>
  rename: (id: string, title: string) => Promise<boolean>
}

let actions: PageBlockActions | null = null

export function setPageBlockActions(next: PageBlockActions): void {
  actions = next
}

export const pageBlockActions: PageBlockActions = {
  createPage: async (parentId) => (actions ? actions.createPage(parentId) : null),
  rename: async (id, title) => (actions ? actions.rename(id, title) : false),
}
