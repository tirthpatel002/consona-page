// Browser flow for the view strip. Run: node e2e/tabs.e2e.mjs (starts its own dev server).
//
// The open view has to be visible in the strip: a reader who opens a view past the strip's right edge could not
// see which view they were in. Measured on the laid-out page, so only real scrolling passes.
import assert from 'node:assert/strict'
import { launch, startServer } from './helpers.mjs'

const server = await startServer(6121)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = false
try {
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(server.url, { waitUntil: 'networkidle2' })
  await page.waitForSelector('.page-document')
  await wait(1600)

  const names = await page.evaluate(() =>
    [...document.querySelectorAll('[role="tab"]')].map((t) => (t.textContent || '').trim()).filter(Boolean),
  )
  assert.ok(names.length > 5, `the strip needs enough views to overflow, saw ${names.length}`)

  for (const name of [names[names.length - 1], 'After January']) {
    const clicked = await page.evaluate((want) => {
      const t = [...document.querySelectorAll('[role="tab"]')].find((x) => (x.textContent || '').trim() === want)
      t?.click()
      return Boolean(t)
    }, name)
    assert.ok(clicked, `no tab named ${name}`)
    await wait(900)
    const m = await page.evaluate(() => {
      const strip = document.querySelector('.page-db__tabs')
      const active = document.querySelector('.page-db__tab-wrap.is-active')
      const s = strip?.getBoundingClientRect()
      const a = active?.getBoundingClientRect()
      return {
        label: (active?.textContent || '').trim(),
        tabLeft: Math.round(a?.left ?? 0),
        tabRight: Math.round(a?.right ?? 0),
        stripLeft: Math.round(s?.left ?? 0),
        stripRight: Math.round(s?.right ?? 0),
        scrollLeft: Math.round(strip?.scrollLeft ?? 0),
      }
    })
    console.log(`${m.label}: tab ${m.tabLeft}-${m.tabRight} in strip ${m.stripLeft}-${m.stripRight}, scrollLeft ${m.scrollLeft}`)
    assert.equal(m.label, name, `the open view is "${m.label}", expected "${name}"`)
    assert.ok(m.tabLeft >= m.stripLeft - 1, `open tab starts at ${m.tabLeft}, left of the strip ${m.stripLeft}`)
    assert.ok(m.tabRight <= m.stripRight + 1, `open tab ends at ${m.tabRight}, past the strip ${m.stripRight}`)
  }
} catch (e) {
  failed = true
  console.error(e)
} finally {
  await browser.close()
  server.stop()
}
if (failed) process.exit(1)
