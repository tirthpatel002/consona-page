import { launch, startServer } from '../e2e/helpers.mjs'
const server = await startServer(5233)
const browser = await launch()
const page = await browser.newPage()
const pause = (ms = 400) => new Promise((r) => setTimeout(r, ms))
await page.setViewport({ width: 1280, height: 900 })
await page.goto(server.url, { waitUntil: 'networkidle0' })
await page.waitForSelector('.ProseMirror')
await pause(800)
const stored = await page.evaluate(async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('page-store'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
  const get = (store) => new Promise((res) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result) })
  const dbs = await get('databases')
  const target = dbs.find((d) => d.id === 'db_q1_programme') ?? dbs[0]
  const rows = (await get('rows')).filter((r) => r.databaseId === target?.id)
  return {
    dbIds: dbs.map((d) => d.id),
    views: (target?.schema?.views ?? []).map((v) => `${v.id}|${v.layout}|${JSON.stringify(v.options)}`),
    rowCount: rows.length,
    firstTarget: rows[0]?.values?.target,
    undatedCount: rows.filter((r) => !r.values?.target).length,
  }
})
console.log('STORED', JSON.stringify(stored))
await page.evaluate(() => {
  const tab = [...document.querySelectorAll('button, [role="tab"]')].find((el) => el.textContent.trim() === 'Cutover calendar')
  tab?.click()
})
await pause(900)
const state = () => page.evaluate(() => ({
  label: document.querySelector('.page-db__cal-label')?.textContent ?? '',
  items: document.querySelectorAll('.page-db__cal-item').length,
  days: document.querySelectorAll('.page-db__cal-day').length,
  todayCells: [...document.querySelectorAll('.page-db__cal-day.is-today')].map((d) => d.getAttribute('data-day')),
  firstDay: document.querySelector('.page-db__cal-day')?.getAttribute('data-day'),
  undated: document.querySelector('.page-db__cal-undated summary')?.textContent ?? null,
  foot: document.querySelector('.page-db__cal-foot')?.textContent ?? null,
}))
console.log('open', JSON.stringify(await state()))
await page.evaluate(() => document.querySelector('[aria-label="Next"]')?.click())
await pause(500)
console.log('after next', JSON.stringify(await state()))
await page.evaluate(() => document.querySelector('[aria-label="Previous"]')?.click())
await pause(500)
console.log('after prev', JSON.stringify(await state()))
await browser.close()
await server.close()
