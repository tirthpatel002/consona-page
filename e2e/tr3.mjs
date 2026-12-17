import { launch, startServer } from './helpers.mjs'
const srv = await startServer(5297)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await page.setViewport({ width: 1280, height: 900 })
await page.goto(srv.url, { waitUntil: 'networkidle2' })
await page.waitForSelector('.page-db')
await wait(1200)
const pt = await page.evaluate(() => {
  const row = document.querySelector('.page-db__row')
  row.scrollIntoView({ block: 'center' })
  const cell = row.querySelectorAll('.page-db__td')[1] ?? row.querySelector('.page-db__td')
  const r = cell.getBoundingClientRect()
  return { x: Math.round(r.left + 30), y: Math.round(r.top + r.height / 2) }
})
await page.mouse.click(pt.x, pt.y)
await wait(900)
console.log(JSON.stringify(await page.evaluate(() => {
  const peek = document.querySelector('[class*="peek"]')
  const panel = document.querySelector('.page-db__peek, .page-db__peek-panel, [class*="peek"]')
  const editables = [...document.querySelectorAll('[contenteditable="true"]')].map((e) => ({
    cls: (e.className || '').toString().slice(0, 40),
    parent: (e.parentElement?.className || '').toString().slice(0, 40),
  }))
  return {
    peekClasses: [...document.querySelectorAll('[class*="peek"]')].map((e) => (e.className || '').toString().slice(0, 60)).slice(0, 8),
    editables: editables.slice(0, 8),
    peekText: (panel?.textContent || '').trim().slice(0, 80),
  }
})))
await browser.close()
srv.stop()
