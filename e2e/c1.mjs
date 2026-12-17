import { launch, startServer } from './helpers.mjs'
const OUT = '/downloads/examples/views'
const srv = await startServer(5273)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const log = []
await page.setViewport({ width: 1280, height: 900 })
await page.goto(srv.url, { waitUntil: 'networkidle2' })
await page.waitForSelector('.page-document')
await wait(900)
// find a control that opens comments
const opener = await page.evaluate(() => {
  const cands = [...document.querySelectorAll('button, [role="button"]')].filter((b) => /comment/i.test((b.getAttribute('aria-label') || '') + (b.getAttribute('title') || '') + (b.textContent || '')))
  return cands.map((b) => ({ label: b.getAttribute('aria-label') || b.getAttribute('title') || (b.textContent || '').trim().slice(0, 20), cls: b.className.toString().slice(0, 30) })).slice(0, 6)
})
log.push(['comment openers', opener])
const opened = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button, [role="button"]')].find((x) => /comment/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '') + (x.textContent || '')))
  if (!b) return false
  b.click()
  return true
})
await wait(800)
log.push(['threads', await page.evaluate(() => {
  const t = [...document.querySelectorAll('.page-comments__thread')]
  return { count: t.length, active: t.map((x) => x.className.includes('is-active')), anchors: t.map((x) => !!x.querySelector('.page-comments__anchor')) }
})])
if (opened) {
  const before = await page.evaluate(() => [...document.querySelectorAll('.page-comments__thread')].map((x) => x.className.includes('is-active')))
  await page.evaluate(() => {
    const anchors = [...document.querySelectorAll('.page-comments__anchor')]
    const target = anchors[anchors.length - 1]
    target?.focus()
  })
  await wait(400)
  const after = await page.evaluate(() => [...document.querySelectorAll('.page-comments__thread')].map((x) => x.className.includes('is-active')))
  log.push(['active before focus', before])
  log.push(['active after focusing the last anchor', after])
  await page.screenshot({ path: `${OUT}/c1-comments-focus-1280.png` })
}
for (const [k, v] of log) console.log(k, JSON.stringify(v))
await browser.close()
srv.stop()
