// Browser flow for the list row's property set. Run: node e2e/list.e2e.mjs (starts its own dev server).
//
// A phone row must carry every property the desktop row carries. Measured on the laid-out page: a property
// that CSS hides is still in the DOM, so only its box tells the truth.
import assert from 'node:assert/strict'
import { launch, startServer } from './helpers.mjs'

const server = await startServer(5833)
const browser = await launch()
const page = await browser.newPage()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = false
try {
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(server.url, { waitUntil: 'networkidle2' })
  await page.waitForSelector('.page-document')
  await wait(1400)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.page-db__tab, [role="tab"]')].find((t) =>
      /after january/i.test(t.textContent || ''),
    )
    b?.click()
  })
  await wait(900)

  const counts = {}
  for (const width of [1280, 390]) {
    await page.setViewport({ width, height: width === 390 ? 844 : 900 })
    await wait(700)
    const m = await page.evaluate(() => {
      const row = document.querySelector('.page-db__list-row')
      const props = [...(row?.querySelectorAll('.page-db__list-prop') ?? [])]
      const shown = props.filter((p) => {
        const box = p.getBoundingClientRect()
        return box.width > 1 && box.height > 1
      })
      const values = shown.map((p) => (p.textContent || '').trim())
      const lines = new Set(shown.map((p) => Math.round(p.getBoundingClientRect().top))).size
      // A link must not end a line on a hyphen: that reads as two broken things.
      const hyphenEnds = shown
        .map((p) => {
          const link = p.querySelector('a')
          if (!link) return null
          // Walk the link's characters, so this measures the rendering rather than any particular markup.
          const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT)
          const lines = new Map()
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const text = node.textContent || ''
            for (let i = 0; i < text.length; i += 1) {
              const range = document.createRange()
              range.setStart(node, i)
              range.setEnd(node, i + 1)
              const box = range.getBoundingClientRect()
              if (!box.height) continue
              const top = Math.round(box.top)
              const ch = text[i] === '\u200B' ? '' : text[i]
              lines.set(top, (lines.get(top) ?? '') + ch)
            }
          }
          return [...lines.values()].filter((text) => text.endsWith('-'))
        })
        .flat()
        .filter(Boolean)
      const clipped = shown.filter((p) => {
        const inner = p.firstElementChild
        return inner && inner.scrollWidth > p.clientWidth + 1
      }).length
      return {
        inDom: props.length,
        shown: shown.length,
        values,
        lines,
        clipped,
        hyphenEnds,
        rowRight: Math.round(row?.getBoundingClientRect().right ?? 0),
        blockRight: Math.round(document.querySelector('.page-db__list')?.getBoundingClientRect().right ?? 0),
      }
    })
    counts[width] = m
    console.log(`${width}: ${m.shown}/${m.inDom} properties shown ${JSON.stringify(m.values)}`)
  }
  assert.ok(counts[1280].shown > 0, 'no properties on the desktop row')
  assert.equal(
    counts[390].shown,
    counts[1280].shown,
    `phone row shows ${counts[390].shown} properties, desktop shows ${counts[1280].shown}`,
  )
  assert.deepEqual(counts[390].values, counts[1280].values, 'phone row carries different values from the desktop row')
  // The block wraps rather than squeezing values into fixed columns, and no value is cut to fit.
  assert.ok(counts[1280].lines > 1, `the block should wrap on a desktop row, it used ${counts[1280].lines} line`)
  assert.ok(
    counts[390].lines >= counts[1280].lines,
    `the narrow block used ${counts[390].lines} lines, the wide one ${counts[1280].lines}`,
  )
  for (const width of [1280, 390]) {
    assert.equal(counts[width].clipped, 0, `${counts[width].clipped} values are cut off at ${width}`)
    assert.deepEqual(
      counts[width].hyphenEnds,
      [],
      `a link ends a line on a hyphen at ${width}: ${JSON.stringify(counts[width].hyphenEnds)}`,
    )
  }
  for (const width of [1280, 390]) {
    assert.ok(
      counts[width].rowRight <= counts[width].blockRight + 1,
      `row reaches ${counts[width].rowRight}, past the block ${counts[width].blockRight} at ${width}`,
    )
  }
} catch (e) {
  failed = true
  console.error(e)
} finally {
  await browser.close()
  server.stop()
}
if (failed) process.exit(1)
