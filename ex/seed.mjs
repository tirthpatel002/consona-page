import { launch, startServer } from '../e2e/helpers.mjs'
import { pageDoc, DATABASE_ID, PAGE_TITLE } from './content.mjs'
import { MEDIA } from './media.mjs'

const SHOTS = '/downloads/examples'
const server = await startServer(5231)
const browser = await launch([
  // Report a mouse: headless Chrome otherwise says there is no pointer, which turns on the sidebar's touch rule.
  '--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2',
])
const page = await browser.newPage()
const pause = (ms = 400) => new Promise((r) => setTimeout(r, ms))
const log = (...a) => console.log(...a)

const opt = (id, name, color) => ({ id, name, color })
const STAGES = [opt('st_discovery', 'Discovery', 'gray'), opt('st_design', 'Design', 'blue'), opt('st_build', 'Build', 'purple'), opt('st_launch', 'Launch', 'green')]
const STATUS = [opt('s_todo', 'Not started', 'gray'), opt('s_doing', 'In progress', 'blue'), opt('s_blocked', 'Blocked', 'red'), opt('s_done', 'Done', 'green')]
const TAGS = [opt('t_risk', 'At risk', 'red'), opt('t_vendor', 'Vendor', 'orange'), opt('t_finance', 'Finance', 'yellow'), opt('t_data', 'Data', 'blue'), opt('t_mobile', 'Mobile', 'purple'), opt('t_search', 'Search', 'green')]
const view = (id, name, layout, extra = {}) => ({
  id, name, layout, filter: null, sorts: [], group: null, subGroup: null, columns: [], calculations: {},
  colors: [], openPagesIn: 'side', wrapCells: false, frozenColumns: 1, showVerticalLines: true, options: {}, ...extra,
})
const props = [
  { id: 'title', name: 'Project', type: 'title', config: {} },
  { id: 'owner', name: 'Owner', type: 'text', config: {} },
  { id: 'stage', name: 'Stage', type: 'select', config: { options: STAGES } },
  { id: 'status', name: 'Status', type: 'status', config: { options: STATUS, groups: [
      { id: 'g_todo', name: 'To-do', color: 'gray', optionIds: ['s_todo'] },
      { id: 'g_doing', name: 'In progress', color: 'blue', optionIds: ['s_doing', 's_blocked'] },
      { id: 'g_done', name: 'Complete', color: 'green', optionIds: ['s_done'] }] } },
  { id: 'tags', name: 'Tags', type: 'multi_select', config: { options: TAGS } },
  { id: 'target', name: 'Target date', type: 'date', config: { includeTime: false } },
  { id: 'budget', name: 'Budget', type: 'number', config: { format: 'dollar', showAs: 'number', divideBy: 100 } },
  { id: 'approved', name: 'Approved', type: 'checkbox', config: {} },
  { id: 'brief', name: 'Brief', type: 'text', config: {} },
  { id: 'cover', name: 'Cover', type: 'files', config: {} },
  { id: 'ref', name: 'Ref', type: 'unique_id', config: { prefix: 'Q1' } },
  { id: 'hours', name: 'Hours', type: 'number', config: { format: 'number', showAs: 'number', divideBy: 1 } },
  { id: 'spec', name: 'Spec', type: 'url', config: {} },
  { id: 'mail', name: 'Owner email', type: 'email', config: {} },
]
const views = [
  view('v_table', 'Monday review', 'table', {
    filter: { and: [{ property: 'status', op: 'not_equals', value: 's_done' }] },
    sorts: [{ property: 'target', direction: 'asc' }],
    group: { property: 'stage', hideEmpty: true, order: [], hidden: [] },
  }),
  view('v_board', 'Standup board', 'board', {
    group: { property: 'stage', hideEmpty: true, order: [], hidden: [] },
    options: { cardSize: 'medium', cardProperties: ['owner', 'status', 'tags', 'target'] },
  }),
  view('v_gallery', 'Gallery', 'gallery', {
    options: { cardSize: 'medium', cover: 'cover', cardProperties: ['owner', 'status', 'tags', 'target'] },
  }),
  // A plain table with no sort and no grouping: the one place a person's own row order is what shows.
  view('v_all', 'All projects', 'table', {}),
  // A narrow table, one of each cell kind, so a cell can be shown on its own without scrolling.
  view('v_cells', 'Cell gallery', 'table', {
    columns: ['title', 'stage', 'tags', 'approved', 'when', 'hours', 'spec', 'mail'].map((id) => ({
      property: id,
      visible: true,
      width: 130,
    })),
  }),
  view('v_list', 'After January', 'list', { filter: { and: [{ property: 'target', op: 'on_or_after', value: '2027-02-01' }] } }),
  view('v_cal', 'Cutover calendar', 'calendar', { options: { dateProperty: 'target', mode: 'month' } }),
  view('v_time', 'Quarter timeline', 'timeline', {
    options: { zoom: 'fit', dateProperty: 'target', colourBy: 'status' },
  }),
]
const PROJECTS = [
  ['Warehouse cutover', 'Tom Okafor', 'st_build', 's_blocked', ['t_data', 't_vendor'], '2027-01-18', 240000, false, 'Move the analytics warehouse to the new platform, with a two-week parallel run.'],
  ['Reconciliation job', 'Priya Raman', 'st_build', 's_doing', ['t_finance', 't_data'], '2027-02-08', 96000, true, 'Nightly reconciliation between the ledger and the warehouse.'],
  ['Search rebuild: indexing', 'Ana Duarte', 'st_build', 's_doing', ['t_search'], '2027-02-15', 120000, true, 'Rebuild the index pipeline; 40% faster on the staging corpus.'],
  ['Search rebuild: ranking', 'Ana Duarte', 'st_design', 's_todo', ['t_search'], '2027-03-08', 60000, false, 'New ranker behind a flag until the relevance review.'],
  ['Mobile release train 4.2', 'Sam Whitfield', 'st_launch', 's_doing', ['t_mobile'], '2027-01-22', 40000, true, 'First release of the quarter, already in review.'],
  ['Mobile release train 4.3', 'Sam Whitfield', 'st_design', 's_todo', ['t_mobile'], '2027-02-26', 40000, false, 'Carries the new onboarding flow.'],
  ['Billing migration', 'Priya Raman', 'st_discovery', 's_todo', ['t_finance'], '2027-04-12', 180000, false, 'Deferred from Q1: needs parallel writes for two weeks.'],
  ['Dashboard freeze notice', 'Priya Raman', 'st_launch', 's_done', [], '2027-01-09', 0, true, 'Publish the freeze with a date, not a promise.'],
  ['Vendor window request', 'Tom Okafor', 'st_build', 's_blocked', ['t_vendor'], '2027-01-15', 0, true, 'Third maintenance window, weekend slot acceptable.'],
  ['Cutover runbook', 'Tom Okafor', 'st_build', 's_doing', ['t_data'], '2027-01-20', 0, true, 'Step-by-step runbook, printed and marked up in review.'],
  ['On-call rota for cutover', 'Sam Whitfield', 'st_design', 's_doing', [], '2027-01-19', 0, true, 'Second on-call for the cutover weekend.'],
  ['Re-plan memo', 'Priya Raman', 'st_design', 's_todo', [], '2027-02-22', 0, false, 'Draft, circulate, and revise before the last week of February.'],
  ['Dependency list for finance', 'Priya Raman', 'st_launch', 's_done', ['t_finance'], '2027-01-08', 0, true, 'Revised list, agreed with the ledger team.'],
  ['Relevance review pack', 'Ana Duarte', 'st_design', 's_todo', ['t_search'], '2027-03-01', 0, false, 'Queries, judgements and the before/after comparison.'],
  ['Old ranker flag cleanup', 'Ana Duarte', 'st_discovery', 's_todo', ['t_search'], '2027-03-19', 0, false, 'Remove the flag once the new ranker is signed off.'],
  ['Warehouse cost review', 'Tom Okafor', 'st_discovery', 's_todo', ['t_data', 't_finance'], '2027-02-12', 0, false, 'Compare the first month of spend with the forecast.'],
  ['Ledger parallel writes', 'Priya Raman', 'st_build', 's_blocked', ['t_finance'], '2027-02-05', 0, false, 'Blocked on the reconciliation job.'],
  ['Mobile crash triage', 'Sam Whitfield', 'st_launch', 's_doing', ['t_mobile'], '2027-01-29', 0, true, 'Weekly triage during the release train.'],
  ['Accessibility pass', 'Ana Duarte', 'st_design', 's_todo', [], '2027-03-12', 0, false, 'Keyboard and screen-reader pass over the new onboarding.'],
  ['Vendor escalation', 'Tom Okafor', 'st_build', 's_blocked', ['t_vendor', 't_risk'], '2027-01-14', 0, true, 'Account director escalation if the window is refused.'],
  ['Cutover dry run', 'Tom Okafor', 'st_build', 's_todo', ['t_data'], '2027-02-02', 0, false, 'Full rehearsal on a copy of production.'],
  ['Support macro update', 'Sam Whitfield', 'st_discovery', 's_todo', [], '2027-02-19', 0, false, 'Rewrite the macros for the new billing screen.'],
  ['Finance sign-off', 'Priya Raman', 'st_design', 's_todo', ['t_finance'], '2027-02-25', 0, false, 'Sign-off on the reconciliation output.'],
  ['Search load test', 'Ana Duarte', 'st_build', 's_todo', ['t_search'], '2027-02-11', 0, false, 'Three times peak traffic on the staging corpus.'],
  ['Dashboard request queue', 'Priya Raman', 'st_discovery', 's_todo', [], '2027-03-05', 0, false, 'Answer in March, in the order requests arrived.'],
  ['Data platform training', 'Tom Okafor', 'st_design', 's_todo', ['t_data'], '2027-03-15', 0, false, 'Two sessions for the analyst team after cutover.'],
  ['Release notes 4.2', 'Sam Whitfield', 'st_launch', 's_done', ['t_mobile'], '2027-01-21', 0, true, 'Plain-language notes, one screen.'],
  ['Q1 checkpoint', 'Priya Raman', 'st_discovery', 's_todo', [], '2027-03-26', 0, false, 'Review the quarter against this plan.'],
  ['Retire old composer', 'Ana Duarte', 'st_launch', 's_done', [], '2027-01-30', 0, true, 'Old composer removed after the docs workspace moved.'],
  ['Programme budget review', 'Priya Raman', 'st_design', 's_todo', ['t_finance'], '2027-03-19', 0, false, 'Quarter spend against the approved budget.'],
]
// Days each project runs for. Undefined keeps it a single date, so the timeline shows both kinds.
const SPANS = [
  11, 7, 6, undefined, 4, undefined, 12, undefined, undefined, 5, 3, undefined, undefined, 6, undefined, 4, 8,
  undefined, undefined, 3, 7, undefined, 5, 6, 4, undefined, undefined, undefined, 2, undefined,
]
const plusDays = (iso, days) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
const ICONS = ['\u{1F680}', '', '', '\u26A1', '', '\u{1F4CC}', '', '', '', '\u{1F525}', '', '']
const now = Date.parse('2026-12-15T18:30:00Z')
// A second database with different properties, to show the same card code reads any schema.
const HIRING_ID = 'db_hiring'
const ROLES = [opt('hg_applied', 'Applied', 'gray'), opt('hg_screen', 'Screen', 'blue'), opt('hg_interview', 'Interview', 'purple'), opt('hg_offer', 'Offer', 'green')]
const hiringProps = [
  { id: 'title', name: 'Candidate', type: 'title', config: {} },
  { id: 'role', name: 'Role', type: 'text', config: {} },
  { id: 'hstage', name: 'Stage', type: 'select', config: { options: ROLES } },
  { id: 'email', name: 'Email', type: 'email', config: {} },
  { id: 'portfolio', name: 'Portfolio', type: 'url', config: {} },
  { id: 'interview', name: 'Interview', type: 'date', config: { includeTime: false } },
  { id: 'score', name: 'Score', type: 'number', config: { format: 'percent', showAs: 'bar', divideBy: 100 } },
  { id: 'docs', name: 'Documents', type: 'files', config: {} },
  { id: 'remote', name: 'Remote', type: 'checkbox', config: {} },
]
const hiringViews = [
  view('hv_board', 'Hiring board', 'board', { group: { property: 'hstage', hideEmpty: true, order: [], hidden: [] }, options: { cardSize: 'medium' } }),
  // A table cut down to the two columns that matter here, so the Documents cell is on screen at 1280.
  view('hv_table', 'Hiring table', 'table', {
    columns: [
      { property: 'title', width: 260, visible: true },
      { property: 'docs', width: 420, visible: true },
    ],
  }),
]
const CANDIDATES = [
  ['Nadia Rahman', 'Staff engineer, search', 'hg_interview', 'nadia@example.com', 'https://example.com/nadia', '2027-01-14', 82, true],
  ['Marcus Bell', 'Design lead, platform', 'hg_offer', 'marcus@example.com', 'https://example.com/marcus', '2027-01-09', 91, false],
  ['Ivy Chen', 'Data engineer', 'hg_screen', 'ivy@example.com', '', '2027-01-20', 64, true],
  ['Owen Petrov', 'Mobile engineer', 'hg_applied', 'owen@example.com', 'https://example.com/owen', '', 0, true],
  ['Sara Okonjo', 'Programme manager', 'hg_interview', 'sara@example.com', 'https://example.com/sara', '2027-01-16', 77, false],
  ['Dev Shah', 'Analytics engineer', 'hg_screen', 'dev@example.com', '', '2027-01-22', 58, true],
]
const hiringRows = CANDIDATES.map(([title, role, hstage, email, portfolio, interview, score, remote], i) => ({
  key: `${HIRING_ID}\u0000h${String(i + 1)}`,
  id: `h${String(i + 1)}`,
  databaseId: HIRING_ID,
  values: {
    title, role, hstage, email,
    portfolio,
    interview: interview ? { start: interview } : undefined,
    score,
    docs:
      i === 0
        ? [
            { name: 'portfolio-shot.png', type: 'image/png', url: MEDIA.image },
            { name: 'walkthrough.mp4', type: 'video/mp4', url: MEDIA.video },
            { name: 'cv.pdf', type: 'application/pdf', url: MEDIA.pdf },
          ]
        : i === 1
          ? [{ name: 'cv.pdf', type: 'application/pdf', url: MEDIA.pdf }]
          : [{ name: 'portfolio.png', type: 'image/png', url: MEDIA.image }],
    remote,
  },
  revision: 1, seq: i + 1, createdAt: now + i * 60000, updatedAt: now + i * 60000,
}))
const hiring = {
  id: HIRING_ID,
  schema: { title: 'Hiring pipeline', dataSourceId: 'ds_hiring', properties: hiringProps, views: hiringViews, automations: [], templates: [], locked: false },
  format: 2, revision: 1, createdAt: now, updatedAt: now,
}
pageDoc.content.push(
  { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Hiring pipeline' }] },
  { type: 'paragraph', content: [{ type: 'text', text: 'A different database, with its own properties, drawn by the same card.' }] },
  { type: 'embedBlock', attrs: { blockType: 'database', props: { databaseId: HIRING_ID } } },
)
const rows = PROJECTS.map(([title, owner, stage, status, tags, target, budget, approved, brief], i) => ({
  key: `${DATABASE_ID}\u0000r${String(i + 1).padStart(2, '0')}`,
  id: `r${String(i + 1).padStart(2, '0')}`,
  databaseId: DATABASE_ID,
  ...(ICONS[i % ICONS.length] ? { icon: ICONS[i % ICONS.length] } : {}),
  values: {
    title,
    owner,
    stage,
    status,
    tags,
    target: SPANS[i] ? { start: target, end: plusDays(target, SPANS[i] - 1) } : { start: target },
    budget,
    approved,
    brief, cover: [{ name: 'cover.jpg', url: `https://picsum.photos/seed/q1-${String(i + 1)}/600/300` }], ref: i + 1,
    hours: 8 + ((i * 7) % 40),
    spec: `https://intranet.example.com/specs/q1-${String(i + 1).padStart(2, '0')}`,
    mail: `${owner.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
  },
  revision: 1, seq: i + 1, createdAt: now + i * 60000, updatedAt: now + i * 60000,
}))
const database = {
  id: DATABASE_ID,
  schema: { title: 'Q1 2027 projects', dataSourceId: 'ds_q1_programme', properties: props, views, automations: [], templates: [], locked: false },
  format: 2, revision: 1, createdAt: now, updatedAt: now,
}

try {
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(server.url, { waitUntil: 'networkidle0' })
  await page.waitForSelector('.ProseMirror')
  await pause(700)
  const pageId = await page.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('page-store'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
    const all = await new Promise((res) => { const q = db.transaction('registry').objectStore('registry').getAll(); q.onsuccess = () => res(q.result) })
    return all[0]?.id ?? 'demo-page'
  })
  log('page id', pageId)
  await page.evaluate(async ({ database, rows, pageDoc, PAGE_TITLE, pageId, hiring, hiringRows }) => {
    const open = (name, version, upgrade) => new Promise((res, rej) => {
      const req = indexedDB.open(name, version)
      req.onupgradeneeded = () => upgrade(req.result)
      req.onsuccess = () => res(req.result)
      req.onerror = () => rej(req.error)
    })
    const tx = (db, stores, fn) => new Promise((res, rej) => {
      const t = db.transaction(stores, 'readwrite'); fn(t); t.oncomplete = () => res(null); t.onerror = () => rej(t.error)
    })
    const pages = await open('page-store', 3, () => {})
    await tx(pages, ['pages', 'registry'], (t) => {
      t.objectStore('pages').put({ id: pageId, doc: pageDoc, format: 1, revision: 1, updatedAt: Date.now() })
      t.objectStore('registry').put({ id: pageId, parentId: null, title: PAGE_TITLE, icon: null, order: 0, trashedAt: null, createdAt: Date.now() })
      // Two more pages beside it: a short title and a title far too long for the column, so the row height and the
      // ellipsis are both visible in one shot.
      t.objectStore('registry').put({ id: 'page-short', parentId: null, title: 'Notes', icon: null, order: 1, trashedAt: null, createdAt: Date.now() })
      t.objectStore('registry').put({
        id: 'page-long',
        parentId: null,
        title: 'Vendor contract renewal negotiation timeline and open questions for legal',
        icon: null,
        order: 2,
        trashedAt: null,
        createdAt: Date.now(),
      })
    })
    const dbs = await open('page-databases', 1, (db) => {
      db.createObjectStore('databases', { keyPath: 'id' })
      db.createObjectStore('rows', { keyPath: 'key' }).createIndex('databaseId', 'databaseId')
      db.createObjectStore('counters', { keyPath: 'key' })
    })
    await tx(dbs, ['databases', 'rows', 'counters'], (t) => {
      t.objectStore('databases').put(database)
      for (const row of rows) t.objectStore('rows').put(row)
      t.objectStore('counters').put({ key: `${database.id}\u0000seq`, value: rows.length })
      t.objectStore('databases').put(hiring)
      for (const row of hiringRows) t.objectStore('rows').put(row)
      t.objectStore('counters').put({ key: `${hiring.id}\u0000seq`, value: hiringRows.length })
    })
    return true
  }, { database, rows, pageDoc, PAGE_TITLE, pageId, hiring, hiringRows })
  await page.reload({ waitUntil: 'networkidle0' })
  await page.waitForSelector('.ProseMirror')
  // The screenshot browser ships no emoji font, so the shots load one. The product keeps system emoji.
  {
    const fs = await import('node:fs')
    if (fs.existsSync('/tmp/gf.css')) {
      const css = fs.readFileSync('/tmp/gf.css', 'utf8')
      await page.addStyleTag({
        content: css + '\n.page-db__emoji, .page-db__icon-grid button { font-family: "Noto Color Emoji", system-ui, sans-serif; }',
      })
      await pause(1200)
    }
  }
  await pause(1500)
  log('blocks', await page.evaluate(() => document.querySelectorAll('.ProseMirror > *').length))
  const shot = async (name) => {
    await page.screenshot({ path: `${SHOTS}/${name}.png` })
    log('shot', name)
  }
  await shot('page-desktop-top')
  // Header and body alignment in a wide table: scroll the body and check each header still sits over its own cells.
  await page.setViewport({ width: 1280, height: 900 })
  await page.evaluate(() => {
    const db = document.querySelector('.page-db')
    const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Monday review')
    tab?.click()
  })
  await pause(700)
  for (const offset of [0, 300, 700]) {
    await page.evaluate((left) => {
      const scroller = document.querySelector('.page-db__scroll')
      if (scroller) scroller.scrollLeft = left
    }, offset)
    await pause(300)
    log(
      `column alignment at scrollLeft ${String(offset)}`,
      JSON.stringify(
        await page.evaluate(() => {
          const heads = [...document.querySelectorAll('.page-db__th')]
          const row = document.querySelector('.page-db__row')
          const cells = [...(row?.querySelectorAll('.page-db__td') ?? [])]
          return heads.map((th, i) => ({
            header: th.getAttribute('data-prop'),
            headerX: Math.round(th.getBoundingClientRect().x),
            cellX: cells[i] ? Math.round(cells[i].getBoundingClientRect().x) : null,
            delta: cells[i] ? Math.round(cells[i].getBoundingClientRect().x - th.getBoundingClientRect().x) : null,
          }))
        }),
      ),
    )
  }
  await page.evaluate(() => {
    const scroller = document.querySelector('.page-db__scroll')
    if (scroller) scroller.scrollLeft = 0
  })
  await pause(200)

  // The option colour picker: the shared editor picker, opened from an option in the properties panel.
  await page.setViewport({ width: 1280, height: 900 })
  await page.evaluate(() => {
    const db = document.querySelector('.page-db')
    const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Monday review')
    tab?.click()
  })
  await pause(700)
  await page.evaluate(() => {
    document.querySelector('.page-db [aria-label="Properties"]')?.click()
  })
  await pause(700)
  log(
    'panel probe',
    JSON.stringify(
      await page.evaluate(() => ({
        tabs: [...document.querySelectorAll('[role="tab"]')].map((t) => (t.textContent ?? '').trim()),
        hasPropOptions: document.querySelector('.page-db__prop-options') !== null,
        panels: [...document.querySelectorAll('[class*="page-db__panel"], [class*="page-db__side"]')].map((n) => n.className).slice(0, 6),
      })),
    ),
  )
  log(
    'option chips',
    JSON.stringify(
      await page.evaluate(() => {
        const chips = [...document.querySelectorAll('.page-db__chip--control')]
        return {
          count: chips.length,
          labels: chips.slice(0, 6).map((s) => s.getAttribute('aria-label')),
          sizes: chips.slice(0, 3).map((s) => {
            const r = s.getBoundingClientRect()
            return { w: Math.round(r.width), h: Math.round(r.height) }
          }),
        }
      }),
    ),
  )
  await page.evaluate(() => {
    const chip = [...document.querySelectorAll('.page-db__chip--control')][0]
    chip?.scrollIntoView({ block: 'center' })
    chip?.click()
  })
  await pause(600)
  log(
    'picker open',
    JSON.stringify(
      await page.evaluate(() => {
        const group = document.querySelector('[role="group"][aria-label="Option colour"]')
        const r = group?.getBoundingClientRect()
        return {
          open: group !== null,
          swatches: [...(group?.querySelectorAll('button') ?? [])].map((b) => b.getAttribute('aria-label')),
          box: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
        }
      }),
    ),
  )
  await shot('option-color-picker')
  await page.evaluate(() => {
    const group = document.querySelector('[role="group"][aria-label="Option colour"]')
    const purple = [...(group?.querySelectorAll('button') ?? [])].find((b) => b.getAttribute('aria-label') === 'Purple')
    purple?.click()
  })
  await pause(500)
  await page.evaluate(() => {
    document.querySelector('.page-db [aria-label="Properties"]')?.click()
  })
  await pause(600)
  log(
    'chips after pick',
    JSON.stringify(
      await page.evaluate(() => {
        const chips = [...document.querySelectorAll('.page-db__td .page-db__chip')]
        const stage = chips.filter((c) => (c.textContent ?? '').trim().startsWith('Discovery'))
        return {
          totalChips: chips.length,
          discoveryChips: stage.length,
          discoveryClasses: [...new Set(stage.map((c) => c.className))].slice(0, 2),
          background: stage[0] ? getComputedStyle(stage[0]).backgroundColor : null,
        }
      }),
    ),
  )
  await shot('option-color-chip')

  // Add a files column through the header UI, drag it into the middle, then check every header against its cells.
  await page.setViewport({ width: 1280, height: 900 })
  await page.evaluate(() => {
    const db = document.querySelector('[data-database="db_hiring"]')
    const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Hiring table')
    tab?.click()
    db?.scrollIntoView({ block: 'start' })
  })
  await pause(700)
  await page.evaluate(() => {
    const db = document.querySelector('[data-database="db_hiring"]')
    db?.querySelector('[aria-label="Add a property"]')?.click()
  })
  await pause(400)
  await page.evaluate(() => {
    const item = [...document.querySelectorAll('[role="menuitem"]')].find((b) =>
      (b.textContent ?? '').includes('Files'),
    )
    item?.click()
  })
  await pause(600)
  const dragged = await page.evaluate(() => {
    const ths = [...document.querySelectorAll('[data-database="db_hiring"] .page-db__th')]
    const from = ths[ths.length - 1]
    const to = ths.find((t) => t.getAttribute('data-prop') === 'Documents')
    if (!from || !to) return { ok: false, headers: ths.map((t) => t.getAttribute('data-prop')) }
    const dt = new DataTransfer()
    from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
    to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
    to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }))
    return { ok: true }
  })
  await pause(600)
  log('drag result', JSON.stringify(dragged))
  for (const offset of [0, 300, 700]) {
    await page.evaluate((left) => {
      const scroller = document.querySelector('[data-database="db_hiring"] .page-db__scroll')
      if (scroller) scroller.scrollLeft = left
    }, offset)
    await pause(250)
    log(
      `hiring alignment at scrollLeft ${String(offset)}`,
      JSON.stringify(
        await page.evaluate(() => {
          const db = document.querySelector('[data-database="db_hiring"]')
          const heads = [...(db?.querySelectorAll('.page-db__th') ?? [])]
          const row = db?.querySelector('.page-db__row')
          const cells = [...(row?.querySelectorAll('.page-db__td') ?? [])]
          return heads.map((th, i) => ({
            header: th.getAttribute('data-prop'),
            headerX: Math.round(th.getBoundingClientRect().x),
            cellX: cells[i] ? Math.round(cells[i].getBoundingClientRect().x) : null,
            delta: cells[i] ? Math.round(cells[i].getBoundingClientRect().x - th.getBoundingClientRect().x) : null,
          }))
        }),
      ),
    )
  }
  await page.evaluate(() => {
    const scroller = document.querySelector('[data-database="db_hiring"] .page-db__scroll')
    if (scroller) scroller.scrollLeft = 0
  })
  await pause(200)

  // The select cell: clicking it must open the option card in a real browser.
  await page.setViewport({ width: 1280, height: 900 })
  await page.evaluate(() => {
    const db = document.querySelector('.page-db')
    const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Monday review')
    tab?.click()
  })
  await pause(700)
  const stagePoint = await page.evaluate(() => {
    const chip = document.querySelector('.page-db__td .page-db__tag-trigger .page-db__chip')
    const r = chip?.getBoundingClientRect()
    return r ? { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } : null
  })
  if (stagePoint) {
    await page.mouse.move(stagePoint.x, stagePoint.y)
    await page.mouse.click(stagePoint.x, stagePoint.y)
  }
  await pause(500)
  log(
    'select card',
    JSON.stringify(
      await page.evaluate(() => {
        const card = document.querySelector('.page-db__tagpop')
        const trigger = document.querySelector('.page-db__tag-trigger')
        return {
          open: card !== null,
          triggerExpanded: trigger?.getAttribute('aria-expanded'),
          options: [...(card?.querySelectorAll('[role="option"]') ?? [])].length,
          box: card
            ? (() => {
                const r = card.getBoundingClientRect()
                return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
              })()
            : null,
        }
      }),
    ),
  )
  await shot('cell-select-card')
  await page.keyboard.press('Escape')
  await pause(300)

  // The remove control: absent from the static view, revealed on hover, and nothing moves between the two.
  const measureRow = async () =>
    page.evaluate(() => {
      const db = document.querySelector('[data-database="db_hiring"]')
      const row = db?.querySelector('.page-db__row')
      const thumb = db?.querySelector('.page-db__file-slot')
      const x = db?.querySelector('.page-db__file-x')
      const t = thumb?.getBoundingClientRect()
      return {
        rowHeight: row ? Math.round(row.getBoundingClientRect().height * 10) / 10 : null,
        thumb: t ? { w: Math.round(t.width), h: Math.round(t.height), x: Math.round(t.x) } : null,
        xOpacity: x ? getComputedStyle(x).opacity : null,
        xVisible: x ? getComputedStyle(x).visibility : null,
      }
    })
  await page.mouse.move(900, 780)
  await pause(300)
  log('remove x away', JSON.stringify(await measureRow()))
  await shot('remove-x-away')
  const thumbPoint = await page.evaluate(() => {
    const db = document.querySelector('[data-database="db_hiring"]')
    const thumb = db?.querySelector('.page-db__file-slot')
    const r = thumb?.getBoundingClientRect()
    return r ? { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } : null
  })
  if (thumbPoint) await page.mouse.move(thumbPoint.x, thumbPoint.y)
  await pause(350)
  log('remove x hover', JSON.stringify(await measureRow()))
  await shot('remove-x-hover')
  // A Files cell holding a picture, a video and a document: same square for both kinds of media, chip for the PDF.
  await page.setViewport({ width: 1280, height: 900 })
  await pause(300)
  await page.evaluate(() => {
    const db = document.querySelector('[data-database="db_hiring"]')
    const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Hiring table')
    tab?.click()
  })
  await pause(800)
  await page.evaluate(() => {
    document.querySelector('[data-database="db_hiring"]')?.scrollIntoView({ block: 'start' })
  })
  await pause(400)
  // The Documents column is the second one here, so leave the table unscrolled and the cell sits in plain view.
  await page.evaluate(() => {
    const db = document.querySelector('[data-database="db_hiring"]')
    const scroller = db?.querySelector('.page-db__scroll')
    if (scroller) scroller.scrollLeft = 0
  })
  await pause(400)
  log(
    'files cell',
    JSON.stringify(
      await page.evaluate(() => {
        const db = document.querySelector('[data-database="db_hiring"]')
        const thumbs = [...(db?.querySelectorAll('.page-db__file-thumb') ?? [])]
        const boxes = thumbs.map((t) => {
          const r = t.getBoundingClientRect()
          return { tag: t.tagName.toLowerCase(), w: Math.round(r.width), h: Math.round(r.height) }
        })
        const media = db?.querySelector('.page-db__file-media')
        const chip = db?.querySelector('.page-db__file')
        const row = db?.querySelector('.page-db__row')
        const headers = [...(db?.querySelectorAll('.page-db__th-name') ?? [])].map((n) => (n.textContent ?? '').trim())
        return {
          thumbs: boxes,
          sameSquare: boxes.length > 1 ? boxes.every((b) => b.w === boxes[0]?.w && b.h === boxes[0]?.h) : null,
          opensFullSize: media?.getAttribute('target'),
          chipText: (chip?.textContent ?? '').trim(),
          rowHeight: row ? Math.round(row.getBoundingClientRect().height) : null,
          headers,
        }
      }),
    ),
  )
  await shot('cell-files-thumbnails')

  // The page bar and the title area: breadcrumbs in the bar, cover and icon ghosts in the page above the H1.
  await page.setViewport({ width: 1280, height: 900 })
  await pause(300)
  await page.evaluate(() => window.scrollTo(0, 0))
  await pause(200)
  const barBox = await page.evaluate(() => {
    const banner = document.querySelector('.app-banner')
    const crumbs = document.querySelector('.app-banner__crumbs')
    const ghosts = document.querySelector('.page-title-ghosts')
    const heading = document.querySelector('.ProseMirror > h1')
    const g = ghosts?.getBoundingClientRect()
    const h = heading?.getBoundingClientRect()
    const r = banner?.getBoundingClientRect()
    return {
      bannerHeight: r ? Math.round(r.height * 10) / 10 : null,
      crumbsText: (crumbs?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      headingsInBar: banner?.querySelectorAll('h1').length ?? null,
      ghostButtons: [...(ghosts?.querySelectorAll('button') ?? [])].map((b) => (b.textContent ?? '').trim()),
      ghostOpacity: ghosts ? getComputedStyle(ghosts).opacity : null,
      ghostsInPage: ghosts ? ghosts.closest('.page-document') !== null : false,
      ghostLeft: g ? Math.round(g.left) : null,
      headingLeft: h ? Math.round(h.left) : null,
      ghostBottomToHeadingTop: g && h ? Math.round(h.top - g.bottom) : null,
      headingTop: h ? Math.round(h.top) : null,
      point: h ? { x: Math.round(h.left + 60), y: Math.round(h.top + 12) } : null,
    }
  })
  log('page bar', JSON.stringify(barBox))
  await page.mouse.move(900, 780)
  await pause(250)
  await shot('title-area-resting')
  if (barBox.point) {
    await page.mouse.move(barBox.point.x, barBox.point.y)
    await pause(300)
  }
  log(
    'title area hover',
    JSON.stringify(
      await page.evaluate(() => {
        const ghosts = document.querySelector('.page-title-ghosts')
        return { ghostOpacity: ghosts ? getComputedStyle(ghosts).opacity : null }
      }),
    ),
  )
  await shot('title-area-hover')

  // The sidebar: a short title, the real one and a title far too long for the column, all in one shot.
  // Headless Chrome reports no pointer, which turns on the touch rule that shows every row's actions at once.
  // Tell it there is a mouse, then hover one row, so the shot shows what a desktop actually shows.
  await page.mouse.move(900, 700)
  await pause(200)
  const shortRow = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.pages-tree .pages-row')]
    const target = rows[1] ?? rows[0]
    if (!target) return null
    const r = target.getBoundingClientRect()
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }
  })
  if (shortRow) await page.mouse.move(shortRow.x, shortRow.y)
  await pause(300)
  log(
    'sidebar rows',
    JSON.stringify(
      await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.pages-tree .pages-row')]
        return rows.map((row) => {
          const open = row.querySelector('.pages-open')
          const box = row.getBoundingClientRect()
          const text = open?.getBoundingClientRect()
          const cs = open ? getComputedStyle(open) : null
          return {
            title: (open?.textContent ?? '').trim().slice(0, 30),
            rowHeight: Math.round(box.height * 10) / 10,
            textHeight: text ? Math.round(text.height * 10) / 10 : null,
            line: cs?.lineHeight,
            whiteSpace: cs?.whiteSpace,
            ellipsis: cs?.textOverflow,
            clipped: open ? open.scrollWidth > open.clientWidth : null,
          }
        })
      }),
    ),
  )
  await shot('sidebar-rows')

  // Scroll the page itself: the editor scrolls its own container.
  await page.evaluate(() => window.scrollTo(0, 1500))
  await pause(500)
  await shot('page-desktop-middle')
  await page.evaluate(() => window.scrollTo(0, 3400))
  await pause(500)
  await shot('page-desktop-lower')

  // The database block and each saved view.
  await page.evaluate(() => {
    const db = document.querySelector('.page-db')
    db?.scrollIntoView({ block: 'start' })
  })
  await pause(700)
  const views = ['Monday review', 'Standup board', 'Gallery', 'After January', 'Cutover calendar', 'Quarter timeline']
  const names = ['table', 'board', 'gallery', 'list', 'calendar', 'timeline']
  for (const [i, label] of views.entries()) {
    const clicked = await page.evaluate((text) => {
      const tab = [...document.querySelectorAll('button, [role="tab"]')].find((el) => el.textContent.trim() === text)
      if (tab) { tab.click(); return true }
      return false
    }, label)
    await pause(900)
    log('view', label, clicked)
    await shot(`view-${names[i]}-desktop`)
  }

  // The same card code on a second database with different properties and types.
  for (const [width, height, tag] of [[1280, 900, 'desktop'], [390, 844, 'phone']]) {
    await page.setViewport({ width, height })
    await pause(500)
    await page.evaluate(() => {
      const db = document.querySelector('[data-database="db_hiring"]')
      const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Hiring board')
      tab?.click()
      db?.scrollIntoView({ block: 'start' })
    })
    await pause(900)
    await page.evaluate(() => document.querySelector('[data-database="db_hiring"]')?.scrollIntoView({ block: 'start' }))
    await pause(400)
    await shot(`view-cards-hiring-${tag}`)
  }

  // The card's actions menu, open, so the shot proves it is a menu and not a mark.
  {
    await page.setViewport({ width: 1280, height: 900 })
    await pause(400)
    await page.evaluate(() => {
      const db = document.querySelector('.page-db')
      const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Standup board')
      tab?.click()
    })
    await pause(800)
    await page.evaluate(() => {
      const btn = document.querySelector('.page-db__card-menu-btn')
      btn?.click()
      document.querySelector('.page-db__card')?.scrollIntoView({ block: 'center' })
    })
    await pause(500)
    await shot('view-card-menu-desktop')
  }

  // The row-icon picker opened from the table, so the shot shows it is reachable there.
  {
    await page.setViewport({ width: 1280, height: 900 })
    await pause(400)
    await page.evaluate(() => {
      const db = document.querySelector('.page-db')
      const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Monday review')
      tab?.click()
    })
    await pause(900)
    await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.page-db__row')]
      const row = rows[0]
      row?.scrollIntoView({ block: 'center' })
      row?.querySelector('.page-db__row-menu-btn')?.click()
    })
    await pause(500)
    // The picker is its own popover now: open it from the menu's Icon line.
    await page.evaluate(() => {
      document.querySelector('.page-db__icon-menu-btn')?.click()
    })
    await pause(500)
    // Seed a recently used icon so the picker's memory is visible in the shot.
    await page.evaluate(() => {
      const search = document.querySelector('.page-db__icon-picker input[aria-label="Search icons"]')
      if (search) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        setter?.call(search, 'rocket')
        search.dispatchEvent(new Event('input', { bubbles: true }))
      }
    })
    await pause(300)
    await page.evaluate(() => {
      document.querySelector('.page-db__icon-picker .page-db__icon-grid button')?.click()
    })
    await pause(400)
    await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.page-db__row')]
      rows[0]?.querySelector('.page-db__row-menu-btn')?.click()
    })
    await pause(500)
    await page.evaluate(() => {
      document.querySelector('.page-db__icon-menu-btn')?.click()
    })
    await pause(500)
    // Say out loud where the menu landed, so a clipped menu cannot pass as a good shot.
    log(
      'row menu box',
      JSON.stringify(
        await page.evaluate(() => {
          const menu = document.querySelector('.page-db__row-menu')
          const table = document.querySelector('.page-db__scroll')
          if (!menu) return null
          const m = menu.getBoundingClientRect()
          const t = table?.getBoundingClientRect()
          return {
            menu: { x: Math.round(m.x), y: Math.round(m.y), w: Math.round(m.width), h: Math.round(m.height) },
            table: t ? { x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.width), h: Math.round(t.height) } : null,
            visible: m.height > 40 && m.width > 40,
          }
        }),
      ),
    )
    log(
      'type metrics',
      JSON.stringify(
        await page.evaluate(() => {
          const pick = (sel) => {
            const el = document.querySelector(sel)
            if (!el) return null
            const cs = getComputedStyle(el)
            const r = el.getBoundingClientRect()
            return { sel, font: cs.fontSize, line: cs.lineHeight, height: Math.round(r.height * 10) / 10 }
          }
          return [
            '.ProseMirror p',
            '.pages-sidebar',
            '.pages-row',
            '.pages-open',
            '.page-db__td',
            '.page-db__th',
            '.page-db__card-title',
            '.page-db__tab',
            '.ProseMirror h1',
            '[data-block-type="heading1"]',
            '.page-title',
          ]
            .map(pick)
            .filter(Boolean)
        }),
      ),
    )
    await shot('view-row-icon-picker-table')
    // Close the menu again, so the next shots show the table rather than an open menu.
    await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.page-db__row')]
      rows[0]?.querySelector('.page-db__row-menu-btn')?.click()
    })
    await pause(400)
  }

  // The table gutter: hovering a row shows its selection box and drag handle; the header offers select-all.
  {
    const openView = async (name) => {
      await page.evaluate((viewName) => {
        const db = document.querySelector('.page-db')
        const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === viewName)
        tab?.click()
      }, name)
      await pause(900)
    }
    const hoverRow = async (index) => {
      const box = await page.evaluate((i) => {
        const rows = [...document.querySelectorAll('.page-db__row')]
        const row = rows[i]
        row?.scrollIntoView({ block: 'center' })
        const r = row?.getBoundingClientRect()
        return r ? { x: r.x, y: r.y, h: r.height } : null
      }, index)
      if (box) {
        await page.mouse.move(box.x + 12, box.y + box.h / 2)
        await pause(400)
      }
      return box
    }
    await page.setViewport({ width: 1280, height: 900 })
    await page.keyboard.press('Escape')
    await pause(400)
    await openView('All projects')
    await hoverRow(1)
    await shot('view-table-gutter-hover')
    await page.evaluate(() => {
      document.querySelector('.page-db__select-all')?.click()
    })
    await pause(600)
    await hoverRow(1)
    log(
      'bulk fields',
      JSON.stringify(
        await page.evaluate(() => {
          const bar = document.querySelector('.page-db__bulk')
          const input = bar?.querySelector('.page-db__input')
          const r = input?.getBoundingClientRect()
          return {
            bar: bar ? Math.round(bar.getBoundingClientRect().height) : null,
            value: r ? { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height) } : null,
          }
        }),
      ),
    )
    await shot('view-table-select-all')
    await page.evaluate(() => {
      document.querySelector('.page-db__select-all')?.click()
    })
    await pause(400)
    // A sorted view keeps the handle but says why it will not move the row.
    await openView('Monday review')
    await hoverRow(1)
    await shot('view-table-gutter-sorted')
  }

  // The cell editors themselves, one shot each, in a real table.
  {
    await page.setViewport({ width: 1700, height: 900 })
    await page.keyboard.press('Escape')
    await pause(400)
    // Zoomed out so the whole row of property types is on screen at once, with no sideways scroll.
    await page.evaluate(() => {
      const db = document.querySelector('.page-db')
      const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Cell gallery')
      tab?.click()
    })
    await pause(900)
    const noScroll = async () => {
      await page.evaluate(() => {
        const sc = document.querySelector('.page-db__scroll')
        if (sc) sc.scrollLeft = 0
      })
      await pause(250)
    }
    const cellBox = async (label, index = 0) =>
      page.evaluate(
        ({ name, i }) => {
          const inputs = [...document.querySelectorAll(`.page-db__row [aria-label="${name}"]`)]
          const el = inputs[i]
          el?.scrollIntoView({ block: 'center' })
          const r = el?.getBoundingClientRect()
          return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
        },
        { name: label, i: index },
      )

    let box = await cellBox('Target date start')
    if (box) await page.mouse.click(box.x + 10, box.y + box.h / 2)
    await pause(700)
    await noScroll()
    await shot('cell-date-card')
    await page.keyboard.press('Escape')
    await pause(400)

    await page.mouse.click(700, 210)
    await pause(300)
    box = await cellBox('Stage')
    if (box) await page.mouse.click(box.x + 10, box.y + box.h / 2)
    await pause(700)
    log('select card open', await page.evaluate(() => Boolean(document.querySelector('.page-db__tagpop'))))
    log('date card open', await page.evaluate(() => Boolean(document.querySelector('.page-db__datepop'))))
    await noScroll()
    await shot('cell-select-card')
    await page.keyboard.press('Escape')
    await pause(400)

    box = await cellBox('Hours')
    if (box) {
      await page.mouse.click(box.x + 20, box.y + box.h / 2)
      // Clear what is there first, so the shot shows exactly what was typed.
      await page.keyboard.down('Control')
      await page.keyboard.press('a')
      await page.keyboard.up('Control')
      await page.keyboard.type('1,250')
      await page.keyboard.press('Enter')
    }
    await pause(600)
    await noScroll()
    await shot('cell-number-typed')

    const linkBox = await cellBox('Spec')
    if (linkBox) await page.mouse.move(linkBox.x + 20, linkBox.y + linkBox.h / 2)
    await pause(400)
    await noScroll()
    await shot('cell-link-display')
    const edit = await page.evaluate(() => {
      const row = document.querySelector('.page-db__row')
      const b = row?.querySelector('.page-db__linkcell-edit')
      const cell = row?.querySelector('.page-db__linkcell')
      const c = cell?.getBoundingClientRect()
      const r = b?.getBoundingClientRect()
      return r && c ? { x: r.x, y: r.y, w: r.width, h: r.height, cx: c.x, cy: c.y, ch: c.height } : null
    })
    if (edit) await page.mouse.move(edit.cx + 5, edit.cy + edit.ch / 2)
    await pause(300)
    if (edit) await page.mouse.click(edit.x + edit.w / 2, edit.y + edit.h / 2)
    await pause(500)
    await noScroll()
    await shot('cell-link-edit')
    await page.keyboard.press('Escape')
    await pause(400)

    box = await cellBox('Approved')
    if (box) await page.mouse.move(box.x + 6, box.y + box.h / 2)
    await pause(400)
    await noScroll()
    await shot('cell-checks-tags')
  }

  // The view row at a narrow width: one line, scrolling, with Add view at the end of the scroll.
  for (const [width, tag] of [[900, 'wide'], [560, 'narrow']]) {
    await page.setViewport({ width, height: 900 })
    await pause(600)
    await page.evaluate(() => {
      const db = document.querySelector('.page-db')
      const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Cell gallery')
      tab?.click()
      const strip = document.querySelector('.page-db__tabs')
      strip?.scrollIntoView({ block: 'center' })
    })
    await pause(700)
    log(
      `toolbar ${tag}`,
      JSON.stringify(
        await page.evaluate(() => {
          const bar = document.querySelector('.page-db__toolbar')
          if (!bar) return null
          const r = bar.getBoundingClientRect()
          const rows = new Set([...bar.children].map((c) => Math.round(c.getBoundingClientRect().top)))
          const newBtn = bar.querySelector('.page-db__new')
          const nb = newBtn?.getBoundingClientRect()
          return {
            height: Math.round(r.height),
            rows: rows.size,
            newOnRight: nb ? Math.round(r.right - nb.right) : null,
            moreVisible: (() => {
              const m = bar.querySelector('.page-db__toolbar-more')
              return m ? getComputedStyle(m).display !== 'none' : false
            })(),
          }
        }),
      ),
    )
    log(
      `tabs ${tag}`,
      JSON.stringify(
        await page.evaluate(() => {
          const strip = document.querySelector('.page-db__tabs')
          if (!strip) return null
          const r = strip.getBoundingClientRect()
          const rows = new Set(
            [...strip.children].map((c) => Math.round(c.getBoundingClientRect().top)),
          )
          return {
            height: Math.round(r.height),
            rows: rows.size,
            scrolls: strip.scrollWidth > strip.clientWidth + 1,
            addViewInside: Boolean(strip.querySelector('.page-db__tab-add-text')),
          }
        }),
      ),
    )
    await shot(`view-tabs-${tag}`)
    await page.evaluate(() => {
      const bar = document.querySelector('.page-db__toolbar')
      bar?.scrollIntoView({ block: 'center' })
    })
    await pause(300)
    await shot(`view-toolbar-${tag}`)
    await page.evaluate(() => {
      window.scrollTo(0, 0)
      const bar = document.querySelector('.page-toolbar')
      bar?.scrollIntoView({ block: 'start' })
    })
    await pause(400)
    log(
      `pagebar ${tag}`,
      JSON.stringify(
        await page.evaluate(() => {
          const bar = document.querySelector('.page-toolbar')
          if (!bar) return null
          const r = bar.getBoundingClientRect()
          return {
            height: Math.round(r.height),
            scrolls: bar.scrollWidth > bar.clientWidth + 1,
            more: Boolean(bar.querySelector('.page-toolbar__more')),
            insertBlock: Boolean(
              [...bar.querySelectorAll('button')].find((b) => /Insert block/.test(b.textContent || '')),
            ),
          }
        }),
      ),
    )
    await shot(`page-bar-${tag}`)
  }

  // The view options with the card-property checkboxes, so the shot shows the control exists.
  {
    await page.setViewport({ width: 1280, height: 900 })
    await pause(400)
    await page.evaluate(() => {
      const db = document.querySelector('.page-db')
      const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Standup board')
      tab?.click()
    })
    await pause(800)
    await page.evaluate(() => {
      document.querySelector("[aria-label=\"View settings\"]")?.click()
    })
    await pause(600)
    await shot('view-card-properties-options')
  }

  for (const [width, height, tag] of [[390, 844, 'phone'], [768, 1024, 'tablet']]) {
    await page.setViewport({ width, height })
    await pause(600)
    await page.evaluate(() => window.scrollTo(0, 0))
    await pause(400)
    await shot(`page-${tag}-top`)
    await page.evaluate((label) => {
      const tab = [...document.querySelectorAll('button, [role="tab"]')].find((el) => el.textContent.trim() === label)
      tab?.click()
      const db = document.querySelector('.page-db')
      db?.scrollIntoView({ block: 'start' })
    }, 'Monday review')
    await pause(900)
    await shot(`view-table-${tag}`)
    await page.evaluate((label) => {
      const tab = [...document.querySelectorAll('button, [role="tab"]')].find((el) => el.textContent.trim() === label)
      tab?.click()
    }, 'Standup board')
    await pause(900)
    await shot(`view-board-${tag}`)
  }
  for (const [width, height, tag] of [
    [390, 844, 'phone'],
    [768, 1024, 'tablet'],
    [1280, 900, 'desktop-v2'],
  ]) {
    await page.setViewport({ width, height })
    await pause(600)
    await page.evaluate((label) => {
      const tab = [...document.querySelectorAll('button, [role="tab"]')].find((el) => el.textContent.trim() === label)
      tab?.click()
    }, 'Quarter timeline')
    await pause(900)
    await page.evaluate(() => {
      document.querySelector('.page-db__timeline')?.scrollIntoView({ block: 'start' })
    })
    await pause(400)
    await shot(`view-timeline-${tag}`)
  }
  await page.setViewport({ width: 390, height: 844 })
  await pause(500)
  const diag = await page.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return { sel, cls: String(el.className).slice(0, 60), display: cs.display, w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left) }
    }
    return {
      viewport: window.innerWidth,
      shell: pick('.app-shell'),
      sidebar: pick('.pages-sidebar'),
      pane: pick('.pages-pane'),
      toggle: pick('.pages-toggle'),
      toolbar: pick('.page-toolbar, [class*="toolbar"]'),
      editor: pick('.page-shell, .ProseMirror'),
      body: pick('body'),
      chain: (() => {
        const out = []
        let el = document.querySelector('.ProseMirror')
        while (el && out.length < 6) {
          const cs = getComputedStyle(el)
          const r = el.getBoundingClientRect()
          out.push({ cls: String(el.className).slice(0, 40), w: Math.round(r.width), pl: cs.paddingLeft, pr: cs.paddingRight, maxW: cs.maxWidth })
          el = el.parentElement
        }
        return out
      })(),
      nativeTable: (() => {
        const t = document.querySelector('.native-table__table')
        const shell = document.querySelector('.native-table__scroll')
        if (!t || !shell) return null
        const cs = getComputedStyle(t)
        const ss = getComputedStyle(shell)
        return { minWidth: cs.minWidth, width: cs.width, tableLayout: cs.tableLayout, shellOverflowX: ss.overflowX, shellWidth: Math.round(shell.getBoundingClientRect().width), inlineStyle: t.getAttribute('style') }
      })(),
    }
  })
  log('DIAG', JSON.stringify(diag, null, 1))
  await page.setViewport({ width: 1100, height: 900 })
  await pause(500)
  const snap = await page.evaluate(() => {
    const css = [...document.styleSheets]
      .map((sheet) => {
        try { return [...sheet.cssRules].map((r) => r.cssText).join('\n') } catch { return '' }
      })
      .join('\n')
    const doc = document.querySelector('.page-document')
    return { css, html: doc ? doc.outerHTML : '' }
  })
  const fs = await import('node:fs')
  fs.mkdirSync('/tmp/probe/ex/out', { recursive: true })
  fs.writeFileSync('/tmp/probe/ex/out/captured.json', JSON.stringify(snap))
  const thDiag = await page.evaluate(() => {
    const th = document.querySelector('.page-db__th')
    const btn = th?.querySelector('.page-db__th-btn')
    const name = th?.querySelector('.page-db__th-name')
    const box = (el) => (el ? { w: Math.round(el.getBoundingClientRect().width) } : null)
    return { th: box(th), btn: box(btn), name: box(name), thCls: th?.className ?? null }
  })
  log('THDIAG', JSON.stringify(thDiag))
  await page.setViewport({ width: 1280, height: 900 })
  await pause(400)
  await page.evaluate((label) => {
    const tab = [...document.querySelectorAll('button, [role="tab"]')].find((el) => el.textContent.trim() === label)
    tab?.click()
  }, 'Monday review')
  await pause(900)
  const thDiag2 = await page.evaluate(() => {
    const th = document.querySelector('.page-db__th')
    const wrap = th?.firstElementChild
    const btn = th?.querySelector('.page-db__th-btn')
    const name = th?.querySelector('.page-db__th-name')
    const box = (el) => (el ? { tag: el.tagName, cls: String(el.className).slice(0, 30), w: Math.round(el.getBoundingClientRect().width), display: getComputedStyle(el).display, minW: getComputedStyle(el).minWidth } : null)
    return { th: box(th), wrap: box(wrap), btn: box(btn), name: box(name) }
  })
  log('THDIAG2', JSON.stringify(thDiag2))
  log('snapshot', snap.html.length, snap.css.length)
  await page.setViewport({ width: 1600, height: 1000 })
  await pause(500)
  await page.evaluate(() => window.scrollTo(0, 0))
  await pause(300)
  await shot('page-wide-1600')
  await page.evaluate(() => {
    const db = document.querySelector('.page-db')
    db?.scrollIntoView({ block: 'start' })
  })
  await pause(700)
  await shot('view-table-wide-1600')
  for (const [w, h, tag] of [[390, 844, 'phone'], [768, 1024, 'tablet']]) {
    await page.setViewport({ width: w, height: h })
    await pause(400)
    await page.evaluate(() => {
      document.querySelector('.page-db')?.scrollIntoView({ block: 'start' })
      const bar = document.querySelector('.page-db__toolbar')
      const btn = [...(bar?.querySelectorAll('button') ?? [])].find((b) => b.textContent.trim().startsWith('Filter'))
      btn?.click()
    })
    await pause(600)
    await shot(`filter-panel-${tag}`)
    await page.evaluate(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    await pause(300)
  }
  for (const [w, h, tag] of [[768, 1024, 'tablet'], [390, 844, 'phone']]) {
    await page.setViewport({ width: w, height: h })
    await pause(400)
    await page.evaluate(() => window.scrollTo(0, 0))
    await pause(300)
    await shot(`toolbar-${tag}`)
    const opened = await page.evaluate(() => {
      const btn = document.querySelector('[aria-label="More tools"]')
      if (!btn) return false
      btn.click()
      return true
    })
    await pause(600)
    log('overflow opened', tag, opened)
    await shot(`toolbar-overflow-${tag}`)
    await page.evaluate(() => {
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    })
    await pause(300)
  }
  await page.setViewport({ width: 768, height: 1024 })
  await pause(400)
  await page.evaluate(() => {
    document.querySelector('[aria-label="More tools"]')?.click()
  })
  await pause(600)
  await page.evaluate(() => {
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
  })
  await pause(300)
  await page.setViewport({ width: 1280, height: 900 })
  await pause(500)
  await page.evaluate((label) => {
    const tab = [...document.querySelectorAll('button, [role="tab"]')].find((el) => el.textContent.trim() === label)
    tab?.click()
  }, 'Cutover calendar')
  await pause(900)
  await page.evaluate(() => {
    document.querySelector('.page-db__calendar')?.scrollIntoView({ block: 'start' })
  })
  await pause(400)
  const calState = async () =>
    JSON.stringify(
      await page.evaluate(() => ({
        label: document.querySelector('.page-db__cal-label')?.textContent ?? '',
        items: document.querySelectorAll('.page-db__cal-item').length,
      })),
    )
  log('cal open', await calState())
  await shot('cal-open-desktop')
  for (let k = 0; k < 2; k += 1) {
    await page.evaluate(() => {
      document.querySelector('[aria-label="Previous"]')?.click()
    })
    await pause(450)
  }
  log('cal after two prev', await calState())
  await shot('cal-after-two-prev')
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.page-db__cal-head button')].find((b) => b.textContent.trim() === 'Today')
    btn?.click()
  })
  await pause(600)
  log('cal after today', await calState())
  await shot('cal-after-today')
  log('done')
} catch (error) {
  log('FAILED', error?.stack ?? error)
} finally {
  await browser.close()
  server.stop()
}

