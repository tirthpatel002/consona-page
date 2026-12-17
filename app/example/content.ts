import type { JSONContent } from '@tiptap/core'

// The example page the app opens on: one page that carries every block the editor has, written the way a
// real plan page is written, so the whole surface can be seen and tested in one place.
const t = (text: string, marks?: object) => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const p = (...content: object[]) => ({ type: 'paragraph', content })
const h = (level: number, text: string) => ({ type: 'heading', attrs: { level }, content: [t(text)] })
const ul = (...items: string[]) => ({ type: 'bulletList', content: items.map((i) => ({ type: 'listItem', content: [p(t(i))] })) })
const ol = (...items: string[]) => ({ type: 'orderedList', content: items.map((i) => ({ type: 'listItem', content: [p(t(i))] })) })
const task = (checked: boolean, text: string) => ({
  type: 'taskList',
  content: [{ type: 'taskItem', attrs: { checked }, content: [p(t(text))] }],
})
const quote = (text: string) => ({ type: 'blockquote', content: [p(t(text))] })
const code = (language: string, text: string) => ({ type: 'codeBlock', attrs: { language }, content: [t(text)] })
const hr = () => ({ type: 'horizontalRule' })
const callout = (title: string, body: string) => ({
  type: 'embedBlock',
  attrs: { blockType: 'callout', props: { variant: 'info', title, body } },
})
const toggle = (title: string, body: string, level = 2) => ({
  type: 'embedBlock',
  attrs: { blockType: 'toggle', props: { open: true, level, title, body } },
})
const image = (src: string, caption: string) => ({ type: 'media', attrs: { kind: 'image', src, width: null, align: 'center' }, content: [t(caption)] })
const table = (rows: string[][]) => ({
  type: 'table',
  content: rows.map((cells, r) =>
    r === 0
      ? { type: 'tableRow', content: cells.map((c) => ({ type: 'tableHeader', content: [p(t(c))] })) }
      : { type: 'tableRow', content: cells.map((c) => ({ type: 'tableCell', content: [p(t(c))] })) },
  ),
})
const columns = (...cols: object[][]) => ({
  type: 'columnList',
  attrs: { layout: 'columns', tracks: null },
  content: cols.map((blocks) => ({ type: 'column', attrs: { width: 1 }, content: blocks })),
})
const database = (databaseId: string) => ({ type: 'embedBlock', attrs: { blockType: 'database', props: { databaseId } } })


const embed = (blockType: string, props: object) => ({ type: 'embedBlock', attrs: { blockType, props } })
const card = (tone: 'plain' | 'muted' | 'accent', ...blocks: object[]) => ({ type: 'card', attrs: { tone }, content: blocks })
const video = (src: string, caption: string) => ({ type: 'media', attrs: { kind: 'video', src, align: 'center' }, content: [t(caption)] })
const audio = (src: string, caption: string) => ({ type: 'media', attrs: { kind: 'audio', src, align: 'center' }, content: [t(caption)] })
const file = (src: string, name: string) => ({ type: 'media', attrs: { kind: 'file', src, name } })

export const DATABASE_ID = 'db_q1_programme'
export const EXAMPLE_PAGE_TITLE = 'Q1 2027 programme plan'
/** A child page the example references with a page block, so the page tree has a second node to show. */
export const CHILD_PAGE_ID = 'page-cutover-runbook'
export const CHILD_PAGE_TITLE = 'Cutover runbook'

export const examplePageDoc: JSONContent = {
  type: 'doc',
  content: [
    h(1, 'Q1 2027 programme plan'),
    p(
      t('This page is the working plan for the first quarter of 2027, written the way the team actually writes: prose first, then the lists and tables that carry the detail. It is deliberately long, because a page that only looks good when it is short is not a page anyone can use. '),
      t('Everything here is meant to be read by someone who joined last week', [{ type: 'bold' }]),
      t(' and needs to know what we are shipping, who owns it, and what would make us stop.'),
    ),
    callout(
      'What changed since December',
      'We moved the billing migration out of Q1. The reason is in the risks table below: the ledger team cannot run parallel writes until the reconciliation job is signed off, and that work landed two weeks late.',
    ),
    h(2, 'Where we are'),
    p(
      t('Three of the four streams are on plan. The fourth, the data platform move, is three weeks behind and the gap is not closing on its own. The short version is that the warehouse cutover depends on a vendor maintenance window we do not control, and we have already used the two windows that were available in January.'),
    ),
    ul(
      'Billing migration: deferred to Q2, dependencies documented and agreed with finance.',
      'Search rebuild: on plan, indexing is 40% faster on the staging corpus.',
      'Data platform move: three weeks behind, vendor window is the constraint.',
      'Mobile release train: on plan, the first release of the quarter is already in review.',
    ),
    h(2, 'What we are doing about it'),
    ol(
      'Ask the vendor for a third maintenance window and accept a weekend slot if one is offered.',
      'Move two engineers from search to the reconciliation job for three weeks.',
      'Freeze new dashboard requests until the cutover is complete.',
      'Re-plan the quarter in the last week of February, not before, so the numbers mean something.',
    ),
    quote('A plan that cannot survive a bad week is a wish with a timeline attached.'),
    h(2, 'This week'),
    task(true, 'Send the revised dependency list to finance.'),
    task(true, 'Book the vendor call for Thursday, with the ledger team in the room.'),
    task(false, 'Draft the re-plan memo and circulate it for comment.'),
    task(false, 'Confirm the weekend window does not break the on-call rota.'),
    hr(),
    h(2, 'Risks'),
    p(t('The table below is the one we review on Monday. It is short on purpose: if a risk is not on this list, it is not being managed, it is being hoped about.')),
    table([
      ['Risk', 'Owner', 'Likelihood', 'What we do about it'],
      ['Vendor window slips again', 'Priya Raman', 'High', 'Ask for a weekend slot; escalate to the account director'],
      ['Reconciliation job runs late', 'Tom Okafor', 'Medium', 'Two engineers move over for three weeks'],
      ['Search relevance regressions', 'Ana Duarte', 'Medium', 'Keep the old ranker behind a flag until March'],
      ['On-call fatigue during cutover', 'Sam Whitfield', 'Low', 'Add a second on-call for the cutover weekend'],
      ['Dashboard requests pile up', 'Priya Raman', 'High', 'Publish a freeze note with a date, not a promise'],
    ]),
    h(2, 'How the work is split'),
    columns(
      [
        h(3, 'Platform'),
        p(t('The move to the new warehouse, the reconciliation job, and the cutover runbook. Tom owns the plan and Priya owns the vendor relationship, which is the part that decides the date.')),
        p(t('Nothing new starts here until the cutover is done. That is a decision, not a backlog problem.')),
      ],
      [
        h(3, 'Product'),
        p(t('Search rebuild and the dashboard freeze. Ana keeps the old ranker behind a flag so a regression is a config change rather than an incident.')),
        p(t('Requests that arrive during the freeze go on a list with the date they arrived. We answer them in March, in order.')),
      ],
    ),
    h(2, 'The note we send to the wider team'),
    p(t('Short, plain, and specific about what is late. People forgive a slip they can see coming; they do not forgive one they find out about at the end of the quarter.')),
    code(
      'markdown',
      'Q1 update - week 3\n\nOn plan: search rebuild, mobile release train.\nBehind: data platform move (three weeks, vendor window).\nDeferred: billing migration (moves to Q2).\nNext checkpoint: Friday 22 January, revised dependency list.',
    ),
    image('https://picsum.photos/seed/programme-plan/1200/675', 'The cutover runbook, printed and marked up in the Thursday review.'),
    toggle(
      'Why the billing migration moved',
      'The ledger team needs parallel writes for two weeks before we can cut over. Their reconciliation job depends on the warehouse move, so the two cannot run at the same time. Rather than run both badly, we moved billing to Q2 and kept the warehouse on its original date.',
    ),
    toggle(
      'What we will not do this quarter',
      'We will not start a third stream. We will not add a dashboard for a team that has not asked for one in writing. We will not move the checkpoint date to make a status look better.',
    ),
    h(2, 'Everything else the editor carries'),
    p(t('One of each remaining block, in the place a reader would expect to find it, so the whole surface can be looked at on a single page rather than hunted for.')),
    embed('breadcrumb', { items: [{ label: 'Docs' }, { label: 'Plans' }, { label: 'Q1 2027 programme plan' }] }),
    embed('toc', {}),
    card(
      'accent',
      h(3, 'A card holds ordinary blocks'),
      p(t('Text, lists, a code block, media: anything that goes in a page goes in here, on a surface that separates it from the prose around it.')),
      ul('One idea per card.', 'Never nest a card in a card.'),
    ),
    embed('tabs', {
      tabs: [
        { id: 'tab-ship', title: 'What we ship', body: 'Search rebuild, mobile release train, and the warehouse cutover if the vendor window holds.' },
        { id: 'tab-hold', title: 'What we hold', body: 'Billing migration and every new dashboard request. Both are dated, neither is dropped.' },
        { id: 'tab-watch', title: 'What we watch', body: 'On-call load during the cutover weekend, and search relevance once the new index is live.' },
      ],
    }),
    embed('equation', { latex: '\\text{slip} = \\frac{\\text{actual} - \\text{planned}}{\\text{planned}} \\times 100' }),
    embed('mermaid', { source: 'flowchart LR\n  A[Plan] --> B[Vendor window]\n  B --> C[Cutover]\n  C --> D[Re-plan]' }),
    embed('templateButton', {
      label: 'Add a risk',
      content: [
        h(3, 'New risk'),
        p(t('Owner: ')),
        p(t('What we do about it: ')),
      ],
    }),
    embed('embed', { url: 'https://player.vimeo.com/video/76979871' }),
    embed('page', { pageId: CHILD_PAGE_ID }),
    embed('synced', { syncId: 'sync-cutover-freeze' }),
    p(t('The same synced block again: edit one, and both change, because there is one body behind them.')),
    embed('synced', { syncId: 'sync-cutover-freeze' }),
    h(3, 'Video, audio and a file'),
    video('/example/cutover-clip.mp4', 'The walkthrough of the cutover dashboard, recorded on the day the freeze started.'),
    audio('/example/vendor-call.mp3', 'The vendor call, trimmed to the part where the window is agreed.'),
    file('/example/cutover-runbook.pdf', 'cutover-runbook.pdf'),
    h(2, 'Projects'),
    p(t('Every project in the quarter is in the database below. It carries the owner, the stage, the target date and the budget, and the views on it are the ones we actually use: a grouped table for the Monday review, a board for the standup, a calendar for the cutover dates, and a list for the things that are late.')),
    database(DATABASE_ID),
  ],
}
