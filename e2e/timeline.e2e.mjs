// Browser flow for the timeline at phone width. Run: node e2e/timeline.e2e.mjs (own dev server).
//
// The row names must stay readable and stay put while the axis moves: a name column that took two thirds of a
// phone left one month on screen, and a name column that scrolled away left bars with nothing to identify them.
import assert from 'node:assert/strict'
import { launch, startServer } from './helpers.mjs'

const server = await startServer(7211)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = false
try {
  await page.setViewport({ width: 390, height: 844 })
  await page.goto(server.url, { waitUntil: 'networkidle2' })
  await page.waitForSelector('.page-document')
  await wait(1600)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="tab"]')].find((t) => /quarter timeline/i.test(t.textContent || ''))
    b?.click()
  })
  await wait(1100)

  const m = await page.evaluate(() => {
    const names = document.querySelector('.page-db__tl-names')
    const scroll = document.querySelector('.page-db__tl-scroll')
    const first = document.querySelector('.page-db__tl-name')
    const bands = [...document.querySelectorAll('.page-db__tl-canvas [class*="band"]')]
    return {
      namesW: Math.round(names?.getBoundingClientRect().width ?? 0),
      namesLeft: Math.round(names?.getBoundingClientRect().left ?? 0),
      viewW: Math.round(scroll?.clientWidth ?? 0),
      contentW: scroll?.scrollWidth ?? 0,
      firstTitle: first?.getAttribute('title') ?? '',
      firstText: (first?.textContent ?? '').trim(),
      firstCut: first ? first.scrollWidth > first.clientWidth + 1 : false,
      months: bands.length,
      viewport: window.innerWidth,
    }
  })
  console.log(`390: names ${m.namesW}px, timeline ${m.viewW} of ${m.contentW}px, ${m.months} months, first name "${m.firstText}" title "${m.firstTitle}"`)

  // The names keep a phone-sized column and the timeline gets the rest.
  assert.ok(m.namesW <= 130, `the name column is ${m.namesW}px on a ${m.viewport}px screen`)
  assert.ok(m.viewW > m.namesW, `the timeline is ${m.viewW}px against a ${m.namesW}px name column`)
  // A truncated name keeps its whole text for a hover or assistive tech.
  if (m.firstCut) assert.equal(m.firstTitle, m.firstText, 'a truncated name carries no full title')
  assert.ok(m.months > 0, 'no month bands on the axis')

  // The name column does not move when the axis scrolls.
  const after = await page.evaluate(() => {
    const scroll = document.querySelector('.page-db__tl-scroll')
    const names = document.querySelector('.page-db__tl-names')
    if (scroll) scroll.scrollLeft = scroll.scrollWidth
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        resolve({
          namesLeft: Math.round(names?.getBoundingClientRect().left ?? 0),
          scrolled: Math.round(scroll?.scrollLeft ?? 0),
        })
      })
    })
  })
  console.log(`after scrolling ${after.scrolled}px the names sit at ${after.namesLeft}`)
  assert.equal(after.namesLeft, m.namesLeft, 'the name column moved with the axis')
  assert.ok(after.scrolled > 0, 'the timeline did not scroll at all')
} catch (e) {
  failed = true
  console.error(e)
} finally {
  await browser.close()
  server.stop()
}
if (failed) process.exit(1)
