import { launch, startServer } from './helpers.mjs'
const OUT = '/downloads/examples/views'
const srv = await startServer(6411)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await page.setViewport({ width: 1280, height: 900 })
await page.goto(srv.url, { waitUntil: 'networkidle2' })
await page.waitForSelector('.page-document')
await wait(1600)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('[role="tab"]')].find((t) => /cutover calendar/i.test(t.textContent || ''))
  b?.click()
})
await wait(1100)
const shoot = async (w, h, name) => {
  await page.setViewport({ width: w, height: h })
  await wait(900)
  await page.evaluate(() => {
    const el = document.querySelector('.page-db')
    if (el) window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 96)
  })
  await wait(400)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  const m = await page.evaluate(() => {
    const cal = document.querySelector('.page-db__cal, [class*="cal"]')
    const cells = [...document.querySelectorAll('.page-db__cal-cell, [class*="cal-cell"]')]
    const items = [...document.querySelectorAll('.page-db__cal-item, [class*="cal-item"]')]
    const wide = [...document.querySelectorAll('.page-db *')]
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 3)
      .map((e) => `${String(e.className).slice(0, 40)}|${Math.round(e.getBoundingClientRect().right)}`)
    return {
      cal: cal ? String(cal.className).slice(0, 60) : null,
      cells: cells.length,
      items: items.length,
      cellW: Math.round(cells[0]?.getBoundingClientRect().width ?? 0),
      docScrollW: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      pastViewport: wide,
    }
  })
  console.log(name, JSON.stringify(m))
}
await shoot(1280, 900, 'calendar-1280')
await shoot(390, 844, 'calendar-390')
await browser.close()
srv.stop()
