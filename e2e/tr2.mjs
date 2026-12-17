import { launch, startServer } from './helpers.mjs'
const OUT = '/downloads/examples/views'
const srv = await startServer(5295)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
page.on('dialog', (d) => d.accept())
const log = []
await page.setViewport({ width: 1280, height: 900 })
await page.goto(srv.url, { waitUntil: 'networkidle2' })
await page.waitForSelector('.page-db')
await wait(1200)

// open the first row's page in the peek and type a marker into its body
const rowPt = await page.evaluate(() => {
  const row = document.querySelector('.page-db__row')
  if (!row) return null
  window.__rowText = (row.textContent || '').trim()
  row.scrollIntoView({ block: 'center' })
  const cell = row.querySelectorAll('.page-db__td')[1] ?? row.querySelector('.page-db__td')
  const r = cell.getBoundingClientRect()
  return { x: Math.round(r.left + 30), y: Math.round(r.top + r.height / 2) }
})
await page.mouse.click(rowPt.x, rowPt.y)
await wait(700)
const peek = await page.evaluate(() => {
  const body = document.querySelector('.page-db__peek-page')
  const editable = body?.querySelector('[contenteditable="true"]')
  if (!editable) return { found: false }
  editable.scrollIntoView({ block: 'center' })
  const r = editable.getBoundingClientRect()
  return { found: true, x: Math.round(r.left + 20), y: Math.round(r.top + 14) }
})
log.push(['peek body', peek])
if (peek.found) {
  await page.mouse.click(peek.x, peek.y)
  await wait(200)
  await page.evaluate(() => document.execCommand('insertText', false, 'MARKER-1 '))
  await wait(600)
  log.push(['body after typing', await page.evaluate(() => (document.querySelector('.page-db__peek-page')?.textContent || '').includes('MARKER-1'))])
}
await page.keyboard.press('Escape')
await wait(400)

// trash the row through the row menu
const menu = await page.evaluate(() => {
  const row = document.querySelector('.page-db__row')
  const btn = row?.querySelector('button[aria-label*="More"], .page-db__row-menu-btn')
  if (!btn) return null
  const b = btn.getBoundingClientRect()
  return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }
})
if (menu) {
  await page.mouse.click(menu.x, menu.y)
  await wait(400)
  const item = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="menuitem"]')].find((n) => /trash/i.test(n.textContent || ''))
    if (!b) return null
    const r = b.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  if (item) { await page.mouse.click(item.x, item.y); await wait(600) }
}
log.push(['trashed', await page.evaluate(() => ({
  live: document.querySelectorAll('.page-db__row').length,
  trash: document.querySelector('[aria-label^="Trash"]')?.getAttribute('aria-label') ?? null,
  inTable: !!document.querySelector('.page-db__row'),
}))])

// reload, then restore from the trash
await page.reload({ waitUntil: 'networkidle2' })
await page.waitForSelector('.page-db')
await wait(1200)
const openTrash = async () => {
  const b = await page.evaluate(() => {
    const el = document.querySelector('[aria-label^="Trash"]')
    if (!el) return null
    el.scrollIntoView({ block: 'center' })
    const r = el.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  if (b) { await page.mouse.click(b.x, b.y); await wait(500) }
}
await openTrash()
log.push(['trash after reload', await page.evaluate(() => ({
  title: document.querySelector('.page-popover .page-db__pop-title')?.textContent ?? null,
  rows: [...document.querySelectorAll('.page-db__trash-row .page-db__trash-title')].map((n) => (n.textContent || '').trim()),
}))])
const restore = await page.evaluate(() => {
  const b = [...document.querySelectorAll('.page-popover button')].find((n) => /restore/i.test(n.textContent || ''))
  if (!b) return null
  const r = b.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
if (restore) { await page.mouse.click(restore.x, restore.y); await wait(800) }
await page.keyboard.press('Escape')
await wait(300)

// the restored row's body still has the marker
const back = await page.evaluate(() => {
  const row = document.querySelector('.page-db__row')
  if (!row) return null
  row.scrollIntoView({ block: 'center' })
  const cell = row.querySelectorAll('.page-db__td')[1] ?? row.querySelector('.page-db__td')
  const r = cell.getBoundingClientRect()
  return { x: Math.round(r.left + 30), y: Math.round(r.top + r.height / 2) }
})
if (back) { await page.mouse.click(back.x, back.y); await wait(800) }
log.push(['restored row body', await page.evaluate(() => ({
  liveRows: document.querySelectorAll('.page-db__row').length,
  marker: (document.querySelector('.page-db__peek-page')?.textContent || '').includes('MARKER-1'),
  peekText: (document.querySelector('.page-db__peek-page')?.textContent || '').trim().slice(0, 60),
}))])
await page.screenshot({ path: `${OUT}/tr2-restored-body-1280.png` })

for (const [k, v] of log) console.log(k, JSON.stringify(v))
await browser.close()
srv.stop()
