import { launch, startServer } from '../e2e/helpers.mjs'
import { pageDoc, DATABASE_ID, PAGE_TITLE } from './content.mjs'

const SHOTS = '/downloads/examples'
const server = await startServer(5231)
const browser = await launch()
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
  view('hv_table', 'Hiring table', 'table', {}),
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
    docs: [{ name: i % 2 === 0 ? 'cv.pdf' : 'portfolio.png', url: `https://example.com/${String(i + 1)}/cv.pdf` }],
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

  await page.setViewport({ width: 1700, height: 900 })
  await page.evaluate(() => {
    const db = document.querySelector('.page-db')
    const tab = [...(db?.querySelectorAll('[role="tab"]') ?? [])].find((el) => el.textContent.trim() === 'Cell gallery')
    tab?.click()
  })
  await pause(900)
  const info = await page.evaluate(() => {
    const btn = document.querySelector('.page-db__row [aria-label="Stage"]')
    if (!btn) return { found: false }
    btn.scrollIntoView({ block: 'center' })
    const r = btn.getBoundingClientRect()
    const at = document.elementFromPoint(r.x + 10, r.y + r.height / 2)
    return {
      found: true,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      atPoint: at ? `${at.tagName}.${at.className}` : null,
      btnClass: btn.className,
    }
  })
  log('info', JSON.stringify(info))
  const r = info.rect
  if (r) {
    await page.mouse.click(r.x + 10, r.y + r.height / 2)
  }
  await pause(150)
  log('after 150ms', await page.evaluate(() => Boolean(document.querySelector('.page-db__tagpop'))))
  log('peek?', await page.evaluate(() => Boolean(document.querySelector('.page-db__peek'))))
  await pause(600)
  log('after 750ms', await page.evaluate(() => Boolean(document.querySelector('.page-db__tagpop'))))
  log('cards', await page.evaluate(() => document.querySelectorAll('.page-db__pop-card').length))

} finally {
  await browser.close()
}
