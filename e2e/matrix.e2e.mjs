// The robustness matrix: every view of the example database, at three widths. Run: node e2e/matrix.e2e.mjs
//
// Two rules hold for every view at every width: the page never scrolls sideways, and nothing inside the database
// block is painted past the block's right edge unless a scroll box of its own can reach it. Both are measured on
// the laid-out page, so a layout that only works on a desktop fails here.
import { launch, startServer } from './helpers.mjs'

const server = await startServer(7311)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = false
const rows = []
try {
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(server.url, { waitUntil: 'networkidle2' })
  await page.waitForSelector('.page-document')
  await wait(1600)

  const views = await page.evaluate(() =>
    [...document.querySelectorAll('.page-db [role="tab"]')].map((t) => (t.textContent || '').trim()).filter(Boolean),
  )

  for (const view of views) {
    const opened = await page.evaluate((want) => {
      const t = [...document.querySelectorAll('.page-db [role="tab"]')].find(
        (x) => (x.textContent || '').trim() === want,
      )
      t?.click()
      return Boolean(t)
    }, view)
    if (!opened) {
      rows.push({ view, width: 0, verdict: 'no tab' })
      failed = true
      continue
    }
    await wait(900)
    for (const width of [1280, 768, 390]) {
      await page.setViewport({ width, height: width === 390 ? 844 : 900 })
      await wait(700)
      const m = await page.evaluate(() => {
        const block = document.querySelector('.page-db')
        const blockRight = Math.round(block?.getBoundingClientRect().right ?? 0)
        // A box that can be scrolled to is allowed to hold something wider than itself, and a box that clips is
        // not painting anything outside: only an unclipped spill is a defect.
        const paintedOutside = (el) => {
          for (let node = el.parentElement; node; node = node.parentElement) {
            const cs = getComputedStyle(node)
            if (/(auto|scroll)/.test(cs.overflowX)) return false
            if (/(hidden|clip)/.test(cs.overflowX)) return false
            if (node === block) break
          }
          return true
        }
        const spills = []
        for (const el of block?.querySelectorAll('*') ?? []) {
          const box = el.getBoundingClientRect()
          if (box.width < 1 || box.height < 1) continue
          if (box.right > blockRight + 1 && paintedOutside(el)) {
            spills.push(`${String(el.className).slice(0, 34)}|${Math.round(box.right)}`)
          }
        }
        const alert = block?.querySelector('[role="alert"]')
        const content = block?.querySelectorAll(
          '.page-db__row, .page-db__card, .page-db__cal-day, .page-db__list-row, .page-db__tl-name, .page-db__chart, .page-db__map, .page-db__form, .page-db__dash, .page-db__person',
        ).length
        const newBtn = block?.querySelector('.page-db__new')
        const newRight = newBtn ? Math.round(newBtn.getBoundingClientRect().right) : 0
        return {
          blockRight,
          newRight,
          pageScroll: document.documentElement.scrollWidth,
          viewport: window.innerWidth,
          spills: spills.slice(0, 3),
          spillCount: spills.length,
          alert: alert ? (alert.textContent || '').slice(0, 40) : '',
          content,
        }
      })
      // A control flush to the viewport edge reads as cut off, and is the same class of defect as the page
      // scrolling sideways: everything in the block keeps a margin from the right edge at every width.
      const inset = m.viewport - m.blockRight
      const newInset = m.newRight ? m.viewport - m.newRight : 99
      const ok =
        m.pageScroll <= m.viewport + 1 && m.spillCount === 0 && !m.alert && m.content > 0 && inset >= 8 && newInset >= 8
      if (!ok) failed = true
      rows.push({
        view,
        width,
        verdict: ok
          ? 'ok'
          : `FAIL page ${m.pageScroll}/${m.viewport} spills ${m.spillCount} inset ${inset} new ${newInset} content ${m.content}`,
        sample: m.spills[0] ?? '',
        inset,
        newInset,
      })
    }
  }
  // A long single name is cut with an ellipsis, not clipped by its box: the rendered text ends in the glyph at
  // every width. Measured on the laid-out label, so a name that is clipped without dots fails here.
  for (const width of [1280, 768, 390]) {
    await page.setViewport({ width, height: width === 390 ? 844 : 900 })
    await page.evaluate(() => {
      const t = [...document.querySelectorAll('.page-db [role="tab"]')].find(
        (x) => (x.textContent || '').trim() === 'All projects',
      )
      t?.click()
    })
    await wait(900)
    const m = await page.evaluate(() => {
      const label = [
        ...document.querySelectorAll('.page-db__td[data-prop="Owner"] .page-db__person .page-db__chip-text'),
      ].find((el) => (el.textContent || '').startsWith('Alexandria'))
      if (!label) return { found: false, text: '', clipped: false }
      return { found: true, text: label.textContent || '', clipped: label.scrollWidth > label.clientWidth + 1 }
    })
    const ok = m.found && m.text.endsWith('\u2026') && !m.clipped
    if (!ok) failed = true
    rows.push({
      view: 'long single name',
      width,
      verdict: ok ? 'ok' : `FAIL name ${m.found ? `"${m.text}"` : 'not found'}${m.clipped ? ' clipped' : ''}`,
      sample: m.text,
      inset: 0,
      newInset: 0,
    })
  }
  for (const r of rows)
    console.log(
      `${r.verdict === 'ok' ? 'ok  ' : 'FAIL'} ${String(r.width).padStart(4)} ${r.view} inset ${r.inset} new ${r.newInset}${r.verdict === 'ok' ? '' : `  ${r.verdict}`}`,
    )
} catch (e) {
  failed = true
  console.error(e)
} finally {
  await browser.close()
  server.stop()
}
if (failed) process.exit(1)
