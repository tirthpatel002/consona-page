import type { JSONContent } from '@tiptap/core'

// The example page the app opens on: one page that carries every block the editor has, written the way a
// real plan page is written, so the whole surface can be seen and tested in one place.
const t = (text: string, marks?: object) => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const p = (...content: object[]) => ({ type: 'paragraph', content })
const h = (level: number, text: string) => ({ type: 'heading', attrs: { level }, content: [t(text)] })
const ul = (...items: string[]) => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [p(t(i))] })),
})
const ol = (...items: string[]) => ({
  type: 'orderedList',
  content: items.map((i) => ({ type: 'listItem', content: [p(t(i))] })),
})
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
const image = (src: string, caption: string) => ({
  type: 'media',
  attrs: { kind: 'image', src, width: null, align: 'center' },
  content: [t(caption)],
})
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
const database = (databaseId: string) => ({
  type: 'embedBlock',
  attrs: { blockType: 'database', props: { databaseId } },
})
/** A linked view: the same stored database, opened on one of its views, shown where the reader needs it. */
const linkedView = (databaseId: string, viewId: string) => ({
  type: 'embedBlock',
  attrs: { blockType: 'linked_database', props: { databaseId, viewId } },
})
/** A grid wraps its cells into rows of equal tracks instead of one row of columns. */
const grid = (tracks: number, ...cells: object[][]) => ({
  type: 'columnList',
  attrs: { layout: 'grid', tracks },
  content: cells.map((blocks) => ({ type: 'column', attrs: { width: 1 }, content: blocks })),
})
/** A link card: the address is the content, so nothing here is invented metadata. */
const bookmark = (src: string) => ({ type: 'media', attrs: { kind: 'bookmark', src } })
/**
 * A container toggle: a title, a level and real blocks inside, not a body in a prop. A container is its own
 * node (a `toggleBlock`), because it owns content rather than storing it in props like an embed does.
 */
const section = (level: 1 | 2 | 3, title: string, open: boolean, ...blocks: object[]) => ({
  type: 'toggleBlock',
  attrs: { props: { open, level, title } },
  content: blocks,
})

const embed = (blockType: string, props: object) => ({ type: 'embedBlock', attrs: { blockType, props } })
const card = (tone: 'plain' | 'muted' | 'accent', ...blocks: object[]) => ({
  type: 'card',
  attrs: { tone },
  content: blocks,
})
const video = (src: string, caption: string) => ({
  type: 'media',
  attrs: { kind: 'video', src, align: 'center' },
  content: [t(caption)],
})
const audio = (src: string, caption: string) => ({
  type: 'media',
  attrs: { kind: 'audio', src, align: 'center' },
  content: [t(caption)],
})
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
      t(
        'This page is the working plan for the first quarter of 2027, written the way the team actually writes: prose first, then the lists and tables that carry the detail. It is deliberately long, because a page that only looks good when it is short is not a page anyone can use. ',
      ),
      t('Everything here is meant to be read by someone who joined last week', [{ type: 'bold' }]),
      t(' and needs to know what we are shipping, who owns it, and what would make us stop.'),
    ),
    callout(
      'What changed since December',
      'We moved the billing migration out of Q1. The reason is in the risks table below: the ledger team cannot run parallel writes until the reconciliation job is signed off, and that work landed two weeks late.',
    ),
    h(2, 'Where we are'),
    p(
      t(
        'Three of the four streams are on plan. The fourth, the data platform move, is three weeks behind and the gap is not closing on its own. The short version is that the warehouse cutover depends on a vendor maintenance window we do not control, and we have already used the two windows that were available in January.',
      ),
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
    p(
      t(
        'The table below is the one we review on Monday. It is short on purpose: if a risk is not on this list, it is not being managed, it is being hoped about.',
      ),
    ),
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
        p(
          t(
            'The move to the new warehouse, the reconciliation job, and the cutover runbook. Tom owns the plan and Priya owns the vendor relationship, which is the part that decides the date.',
          ),
        ),
        p(t('Nothing new starts here until the cutover is done. That is a decision, not a backlog problem.')),
      ],
      [
        h(3, 'Product'),
        p(
          t(
            'Search rebuild and the dashboard freeze. Ana keeps the old ranker behind a flag so a regression is a config change rather than an incident.',
          ),
        ),
        p(
          t(
            'Requests that arrive during the freeze go on a list with the date they arrived. We answer them in March, in order.',
          ),
        ),
      ],
    ),
    h(2, 'The note we send to the wider team'),
    p(
      t(
        'Short, plain, and specific about what is late. People forgive a slip they can see coming; they do not forgive one they find out about at the end of the quarter.',
      ),
    ),
    code(
      'markdown',
      'Q1 update - week 3\n\nOn plan: search rebuild, mobile release train.\nBehind: data platform move (three weeks, vendor window).\nDeferred: billing migration (moves to Q2).\nNext checkpoint: Friday 22 January, revised dependency list.',
    ),
    image(
      'https://picsum.photos/seed/programme-plan/1200/675',
      'The cutover runbook, printed and marked up in the Thursday review.',
    ),
    toggle(
      'Why the billing migration moved',
      'The ledger team needs parallel writes for two weeks before we can cut over. Their reconciliation job depends on the warehouse move, so the two cannot run at the same time. Rather than run both badly, we moved billing to Q2 and kept the warehouse on its original date.',
    ),
    toggle(
      'What we will not do this quarter',
      'We will not start a third stream. We will not add a dashboard for a team that has not asked for one in writing. We will not move the checkpoint date to make a status look better.',
    ),
    h(2, 'Who decides the date'),
    p(
      t(
        'Three things stand between this plan and the cutover, and none of them is engineering capacity. Each one is in the risk table above with a name against it.',
      ),
    ),
    columns(
      [
        h(3, 'The vendor window'),
        p(
          t(
            'Two windows in January, both used. A third needs a weekend slot, and the account director has to agree it in writing before we plan around it.',
          ),
        ),
      ],
      [
        h(3, 'The reconciliation job'),
        p(
          t(
            'Two weeks of parallel writes before billing can move. Until it is signed off the ledger team will not start, and we will not ask them to.',
          ),
        ),
      ],
      [
        h(3, 'The on-call rota'),
        p(
          t(
            'A cutover weekend with one on-call is how a good week turns into two incidents. We add a second on-call or we move the date.',
          ),
        ),
      ],
    ),
    h(2, 'The four streams'),
    p(
      t(
        'One owner and one stop condition per stream, so nobody has to guess what "on plan" means in a status meeting.',
      ),
    ),
    columns(
      [
        h(3, 'Billing migration'),
        p(t('Deferred to Q2. Stop condition: the reconciliation job is not signed off. Owner: Priya Raman.')),
        p(t('Nothing new starts here this quarter.')),
      ],
      [
        h(3, 'Search rebuild'),
        p(
          t(
            'On plan, 40% faster indexing on staging. Stop condition: relevance regressions the old ranker cannot cover. Owner: Ana Duarte.',
          ),
        ),
      ],
      [
        h(3, 'Data platform'),
        p(t('Three weeks behind. Stop condition: the vendor window never lands. Owner: Tom Okafor.')),
      ],
      [
        h(3, 'Mobile release train'),
        p(t('On plan, the first release is in review. Stop condition: none so far. Owner: Sam Whitfield.')),
      ],
    ),
    h(2, 'What the Thursday review looked at'),
    p(
      t(
        'Three shots kept with the notes that were written on them, because the notes are the part that matters a month later.',
      ),
    ),
    grid(
      3,
      [image('https://picsum.photos/seed/review-board/1200/800', 'The board at the start of the review.')],
      [image('https://picsum.photos/seed/review-notes/1200/800', 'The margin notes on the dependency list.')],
      [image('https://picsum.photos/seed/review-runbook/1200/800', 'The runbook page that caused the argument.')],
    ),
    h(2, 'Reading we keep coming back to'),
    p(t('Two links the team opens more than any dashboard. They live here rather than in five separate chat threads.')),
    bookmark('https://status.example.com/vendor'),
    bookmark('https://docs.example.com/reconciliation-design'),
    h(2, 'The vendor call, as it arrived'),
    p(
      t(
        'The recording, the notes and the frame that decided the weekend slot, all linked rather than uploaded, so the page stays small and the originals stay where they belong.',
      ),
    ),
    image(
      'https://picsum.photos/seed/vendor-call-frame/1200/675',
      'The maintenance window as it was shown on the call.',
    ),
    video('/example/cutover-clip.mp4', 'The five minutes where the window is agreed.'),
    audio('/example/vendor-call.mp3', 'The same five minutes as audio, for the people who listen on the way in.'),
    file('https://example.com/vendor-call-notes.txt', 'vendor-call-notes.txt'),
    h(2, 'Where this sits in the workspace'),
    embed('breadcrumb', { items: [{ label: 'Docs' }, { label: 'Plans' }, { label: 'Q1 2027 programme plan' }] }),
    p(
      t(
        'The runbook is its own page, not a section here, because it is read at 2am by someone who is not reading this page.',
      ),
    ),
    embed('page', { pageId: CHILD_PAGE_ID }),
    embed('pageReference', { pageId: CHILD_PAGE_ID }),
    h(2, 'On this page'),
    embed('toc', {}),
    card(
      'accent',
      h(3, 'A card holds ordinary blocks'),
      p(
        t(
          'Text, lists, a code block, media: anything that goes in a page goes in here, on a surface that separates it from the prose around it.',
        ),
      ),
      ul('One idea per card.', 'Never nest a card in a card.'),
    ),
    h(2, 'The two views of the same decision'),
    embed('tabs', {
      tabs: [
        {
          id: 'tab-ship',
          title: 'What we ship',
          body: 'Search rebuild, mobile release train, and the warehouse cutover if the vendor window holds.',
        },
        {
          id: 'tab-hold',
          title: 'What we hold',
          body: 'Billing migration and every new dashboard request. Both are dated, neither is dropped.',
        },
        {
          id: 'tab-watch',
          title: 'What we watch',
          body: 'On-call load during the cutover weekend, and search relevance once the new index is live.',
        },
      ],
    }),
    p(t('The slip, as arithmetic rather than adjectives:')),
    embed('equation', {
      latex: '\\text{slip} = \\frac{\\text{actual} - \\text{planned}}{\\text{planned}} \\times 100',
    }),
    p(t('And the same thing as a flow, for the page people forward to their manager:')),
    embed('mermaid', {
      source: 'flowchart LR\n  A[Plan] --> B[Vendor window]\n  B --> C[Cutover]\n  C --> D[Re-plan]',
    }),
    h(2, 'Adding the next risk'),
    p(
      t(
        'A template button writes the shape of a risk into the page, so the next person does not invent their own headings.',
      ),
    ),
    embed('templateButton', {
      label: 'Add a risk',
      content: [h(3, 'New risk'), p(t('Owner: ')), p(t('What we do about it: '))],
    }),
    h(2, 'The walkthrough, recorded'),
    p(
      t(
        'The dashboard walkthrough, the vendor call as it was recorded, and the runbook as a file: three different things a page has to hold, and none of them is a paragraph.',
      ),
    ),
    video(
      '/example/cutover-clip.mp4',
      'The walkthrough of the cutover dashboard, recorded on the day the freeze started.',
    ),
    audio('/example/vendor-call.mp3', 'The vendor call, trimmed to the part where the window is agreed.'),
    file('/example/cutover-runbook.pdf', 'cutover-runbook.pdf'),
    p(
      t(
        'And the walkthrough as it was streamed on the day, kept as an embed so the page points at the recording rather than copying it:',
      ),
    ),
    embed('embed', { url: 'https://player.vimeo.com/video/76979871' }),
    h(2, 'One sentence, in two places'),
    p(
      t(
        'The freeze note is written once and shown twice. Edit either one and both change, because there is one body behind them.',
      ),
    ),
    embed('synced', { syncId: 'sync-cutover-freeze' }),
    embed('synced', { syncId: 'sync-cutover-freeze' }),
    section(
      1,
      'Appendix: how this page is built',
      true,
      p(
        t(
          'Everything above is written in the editor and stored as blocks. The appendix is where the page explains itself, and it collapses because nobody needs it twice.',
        ),
      ),
      section(
        2,
        'What each block is for',
        true,
        p(
          t(
            'Prose for the argument, lists for the steps, tables for the things reviewed on a date, and an embed for anything that is a widget rather than a sentence.',
          ),
        ),
        section(
          3,
          'Why the appendix is a toggle',
          true,
          p(
            t(
              'A long page read by two audiences needs a place to put the second reading. A collapsed section is that place, and it costs the first reader one line.',
            ),
          ),
        ),
      ),
    ),
    h(2, 'Projects'),
    p(
      t(
        'Every project in the quarter is in the database below. It carries the owner, the stage, the target date and the budget, and the views on it are the ones we actually use: a grouped table for the Monday review, a board for the standup, a calendar for the cutover dates, and a list for the things that are late.',
      ),
    ),
    database(DATABASE_ID),
    h(2, 'The same projects, as the standup board'),
    p(
      t(
        'The board is a linked view of the same rows, not a copy: the standup moves a card here and the table above changes with it.',
      ),
    ),
    linkedView(DATABASE_ID, 'v_board'),
  ],
}
