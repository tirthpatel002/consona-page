/**
 * The showcase frame set: one entry per block the example page carries, plus one per view its database carries.
 * `index` picks the nth match when several blocks share a selector, so the variants stay separate frames.
 * `commit1280` and `commit390` are written by the shooter as each frame is shot at that commit and width; a pass
 * skips the entries already fresh at head, so a run that is cut off resumes instead of starting over.
 * Kept in the repo so the frame list and its selectors are not lost between runs. `select` finds the element to
 * shoot; the first match in document order is the frame. Names are the frame file names, without the width.
 */
export const BLOCK_FRAMES = [
  { name: 'heading-2', label: 'Heading 2', select: 'h2', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'heading-3', label: 'Heading 3', select: 'h3', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'text', label: 'Text', select: '.ProseMirror > p', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'bulleted-list', label: 'Bulleted list', select: 'ul:not(.page-checklist)', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'numbered-list', label: 'Numbered list', select: 'ol', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'checklist', label: 'Checklist', select: 'ul.page-checklist', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'quote', label: 'Quote', select: 'blockquote', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'code', label: 'Code', select: 'pre', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'divider', label: 'Divider', select: 'hr', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'table', label: 'Table', select: 'table', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'callout', label: 'Callout', select: '.node-calloutBlock', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'toggle', label: 'Toggle', select: '.node-toggleBlock', index: 0, commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'toggle-heading-1', label: 'Toggle heading 1', select: '.node-toggleBlock', index: 1, commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'toggle-heading-2', label: 'Toggle heading 2', select: '.node-toggleBlock', index: 2, commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'toggle-heading-3', label: 'Toggle heading 3', select: '.node-toggleBlock', index: 3, commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: '2-columns', label: 'Two columns', select: '.page-columns', index: 0, commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: '3-columns', label: 'Three columns', select: '.page-columns', index: 1, commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: '4-columns', label: 'Four columns', select: '.page-columns', index: 2, commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'grid', label: 'Grid', select: '.page-columns', index: 3, commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'image', label: 'Image', select: 'figure.page-media[data-kind="image"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'video', label: 'Video', select: 'figure.page-media[data-kind="video"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'audio', label: 'Audio', select: 'figure.page-media[data-kind="audio"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'file', label: 'File', select: 'figure.page-media[data-kind="file"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'bookmark', label: 'Bookmark', select: 'figure.page-media[data-kind="bookmark"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'embed', label: 'Embed', select: '[data-block-type="embed"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'equation', label: 'Equation', select: '[data-block-type="equation"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'mermaid', label: 'Diagram', select: '[data-block-type="mermaid"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'synced', label: 'Synced block', select: '[data-block-type="synced"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'page', label: 'Page link', select: '[data-block-type="page"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'page-reference', label: 'Page reference', select: '[data-block-type="pageReference"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'breadcrumb', label: 'Breadcrumb', select: '[data-block-type="breadcrumb"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'table-of-contents', label: 'Table of contents', select: '[data-block-type="toc"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'tabs', label: 'Tabs', select: '[data-block-type="tabs"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'template-button', label: 'Template button', select: '[data-block-type="templateButton"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'database', label: 'Database', select: '[data-block-type="database"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'linked-view', label: 'Linked view', select: '[data-block-type="linked_database"]', commit1280: 'bd9f693', commit390: 'bd9f693' },
]

export const VIEW_FRAMES = [
  { name: 'monday-review', label: 'Table', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'standup-board', label: 'Board', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'gallery', label: 'Gallery', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'all-projects', label: 'Table, every row', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'cell-types', label: 'Table, every property type', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'approve-queue', label: 'Table, button property', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'after-january', label: 'List', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'cutover-calendar', label: 'Calendar', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'quarter-timeline', label: 'Timeline', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'budget-by-stage', label: 'Chart', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'where-the-work-is', label: 'Map', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'request-a-change', label: 'Form', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
  { name: 'programme-dashboard', label: 'Dashboard', commit1280: 'bd9f693', commit390: 'bd9f693', commit1280: 'bd9f693', commit390: 'bd9f693' },
]
