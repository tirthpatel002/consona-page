import { launch, startServer } from './helpers.mjs'
const OUT = '/downloads/examples/views'
const srv = await startServer(5293)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
page.on('dialog', (d) => d.accept())
const log = []
await page.setViewport({ width: 1280, height: 900 })
await page.goto(srv.url, { waitUntil: 'networkidle2' })
await page.waitForSelector('.page-db')
await wait(1200)

// the row we will trash: first row of the first database
const target = await page.evaluate(() => {
  const row = document.querySelector('.page-db__row')
  if (!row) return null
  row.scrollIntoView({ block: 'center' })
  const r = row.getBoundingClientRect()
  const title = row.querySelector('.page-db__td')?.textContent?.trim().slice(0, 30) ?? ''
  return { x: Math.round(r.left + 40), y: Math.round(r.top + r.height / 2), title }
})
log.push(['target row', target])
// open its menu and choose Move to trash
const menu = await page.evaluate(({ x, y }) => {
  const row = [...document.querySelectorAll('.page-db__row')].find((r) => {
    const b = r.getBoundingClientRect()
    return y >= b.top && y <= b.bottom
  })
  const btn = row?.querySelector('.page-db__row-menu-btn, .page-db__row-x, button[aria-label*="More"], button[aria-label*="menu"]')
  if (!btn) return { found: false }
  const b = btn.getBoundingClientRect()
  return { found: true, x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }
}, target)
log.push(['row menu button', menu])
if (menu.found) {
  await page.mouse.click(menu.x, menu.y)
  await wait(400)
  const item = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="menuitem"]')].find((n) => /trash/i.test(n.textContent || ''))
    if (!b) return null
    const r = b.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: b.textContent.trim() }
  })
  log.push(['menu item', item])
  if (item) {
    await page.mouse.click(item.x, item.y)
    await wait(600)
  }
}
const counts = () => page.evaluate(() => ({
  liveRows: document.querySelectorAll('.page-db__row').length,
  trashLabel: document.querySelector('[aria-label^="Trash"]')?.getAttribute('aria-label') ?? null,
}))
log.push(['after trash', await counts()])
await page.screenshot({ path: `${OUT}/tr1-after-trash-1280.png` })

// reload: the trashed row must stay trashed
await page.reload({ waitUntil: 'networkidle2' })
await page.waitForSelector('.page-db')
await wait(1200)
log.push(['after reload', await counts()])

// open the trash and restore
const trashBtn = await page.evaluate(() => {
  const b = document.querySelector('[aria-label^="Trash"]')
  if (!b) return null
  b.scrollIntoView({ block: 'center' })
  const r = b.getBoundingClientRect()
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
})
log.push(['trash button', trashBtn])
if (trashBtn) {
  await page.mouse.click(trashBtn.x, trashBtn.y)
  await wait(500)
  log.push(['trash panel', await page.evaluate(() => {
    const pop = document.querySelector('.page-popover')
    return {
      title: pop?.querySelector('.page-db__pop-title')?.textContent ?? null,
      rows: [...(pop?.querySelectorAll('.page-db__trash-row') ?? [])].map((r) => (r.querySelector('.page-db__trash-title')?.textContent || '').trim()),
      actions: [...(pop?.querySelectorAll('button') ?? [])].map((b) => b.textContent.trim()).filter(Boolean),
    }
  })])
  await page.screenshot({ path: `${OUT}/tr1-trash-panel-1280.png` })
  const restore = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.page-popover button')].find((n) => /restore/i.test(n.textContent || ''))
    if (!b) return null
    const r = b.getBoundingClientRect()
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
  })
  if (restore) {
    await page.mouse.click(restore.x, restore.y)
    await wait(700)
  }
}
log.push(['after restore', await counts()])
log.push(['row titles back', await page.evaluate(() => [...document.querySelectorAll('.page-db__row .page-db__td')].slice(0, 6).map((c) => (c.textContent || '').trim().slice(0, 24)))])
await page.screenshot({ path: `${OUT}/tr1-after-restore-1280.png` })

for (const [k, v] of log) console.log(k, JSON.stringify(v))
await browser.close()
srv.stop()
