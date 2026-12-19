// Browser flow for the calendar's month cells. Run: node e2e/calendar.e2e.mjs (starts its own dev server).
//
// On a phone a month cell is about 45px wide, so a record drawn as a chip showed one letter. Each record is a
// dot there, its name kept in the button's title, and every record is still on the page. Measured on the
// laid-out page: whether the name is drawn is a question about boxes, not about markup.
import assert from 'node:assert/strict'
import { launch, startServer } from './helpers.mjs'

const server = await startServer(6911)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = false
try {
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(server.url, { waitUntil: 'networkidle2' })
  await page.waitForSelector('.page-document')
  await wait(1600)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="tab"]')].find((t) => /cutover calendar/i.test(t.textContent || ''))
    b?.click()
  })
  await wait(1100)

  const counts = {}
  for (const width of [1280, 390]) {
    await page.setViewport({ width, height: width === 390 ? 844 : 900 })
    await wait(800)
    const m = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.page-db__cal-item')]
      const shape = items.map((item) => {
        const box = item.getBoundingClientRect()
        const cs = getComputedStyle(item)
        const range = document.createRange()
        range.selectNodeContents(item)
        const text = range.getBoundingClientRect()
        return {
          w: Math.round(box.width),
          h: Math.round(box.height),
          radius: cs.borderRadius,
          title: item.getAttribute('title') ?? '',
          // Where the name starts is what matters: a desktop chip truncates a long name, so its box ends early.
          textStarts: text.width > 0 && text.left >= box.left - 1 && text.left < box.right,
        }
      })
      // A day that runs out of room counts what it cannot show, and nothing goes missing.
      const days = [...document.querySelectorAll('.page-db__cal-day')].map((cell) => {
        const shown = cell.querySelectorAll('.page-db__cal-item').length
        const more = cell.querySelector('.page-db__cal-more')
        const counted = more ? Number((more.textContent || '').replace('+', '')) : 0
        return { day: cell.dataset['day'], total: Number(cell.dataset['count'] ?? '0'), shown, counted }
      })
      const weekTops = [...new Set(days.map((d) => d.day))].length
      const rowHeights = [...document.querySelectorAll('.page-db__cal-day')].map((c) =>
        Math.round(c.getBoundingClientRect().height),
      )
      return { count: items.length, shape, days, weekTops, rowHeights }
    })
    counts[width] = m
    console.log(
      `${width}: ${m.count} records, first ${m.shape[0]?.w}x${m.shape[0]?.h} radius ${m.shape[0]?.radius}, name starts inside ${m.shape[0]?.textStarts}`,
    )
  }

  for (const width of [1280, 390]) {
    const m = counts[width]
    for (const d of m.days) {
      assert.equal(d.shown + d.counted, d.total, `${d.day} at ${width} shows ${d.shown} + ${d.counted} of ${d.total}`)
    }
    const heights = [...new Set(m.rowHeights)]
    assert.equal(heights.length, 1, `week rows differ at ${width}: ${JSON.stringify(heights)}`)
  }

  // Every record is on the page at both widths.
  assert.equal(
    counts[390].count,
    counts[1280].count,
    `phone shows ${counts[390].count} records, desktop ${counts[1280].count}`,
  )
  assert.ok(counts[1280].count > 10, `only ${counts[1280].count} records on the calendar`)
  // Desktop draws the name; the phone draws a dot and keeps the name for a hover or assistive tech.
  assert.ok(
    counts[1280].shape.every((s) => s.textStarts),
    'a desktop record does not draw its name',
  )
  for (const s of counts[390].shape) {
    assert.equal(s.w, s.h, `a phone record is ${s.w}x${s.h}, not a dot`)
    assert.ok(s.radius.includes('50%'), `a phone record is not round: ${s.radius}`)
    assert.ok(s.title.length > 0, 'a phone record carries no name for assistive tech')
    assert.ok(!s.textStarts, `a phone record draws its name inside a ${s.w}px box`)
  }
} catch (e) {
  failed = true
  console.error(e)
} finally {
  await browser.close()
  server.stop()
}
if (failed) process.exit(1)
