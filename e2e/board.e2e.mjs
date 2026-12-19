// Browser flow for the board's sideways track. Run: node e2e/board.e2e.mjs (starts its own dev server).
//
// The board must scroll inside its own box, not spill into the page: a column that paints past the block's
// right edge is a column no scroll position can reach. Everything here is measured on the laid-out page, so a
// stub cannot make it pass.
import assert from 'node:assert/strict'
import { launch, startServer } from './helpers.mjs'

const server = await startServer(5361)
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
      /standup board/i.test(t.textContent || ''),
    )
    b?.click()
  })
  await wait(900)

  for (const width of [1280, 390]) {
    await page.setViewport({ width, height: width === 390 ? 844 : 900 })
    await wait(600)
    // Each width starts where a reader lands: the board at its beginning.
    await page.evaluate(() => {
      const board = document.querySelector('.page-db__board')
      board.scrollLeft = 0
    })
    await wait(300)
    const m = await page.evaluate(() => {
      const board = document.querySelector('.page-db__board')
      const block = document.querySelector('.page-db')
      const col = document.querySelector('.page-db__column')
      const cols = [...document.querySelectorAll('.page-db__column')]
      const fadeEnd = document.querySelector('.page-db__board-fade[data-side="end"]')
      const fadeStart = document.querySelector('.page-db__board-fade[data-side="start"]')
      return {
        blockRight: block.getBoundingClientRect().right,
        boardRight: board.getBoundingClientRect().right,
        colLeft: col.getBoundingClientRect().left,
        nextColLeft: cols[1]?.getBoundingClientRect().left ?? Number.NaN,
        scrollWidth: board.scrollWidth,
        clientWidth: board.clientWidth,
        scrollLeft: board.scrollLeft,
        pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
        endHidden: fadeEnd.hidden,
        startHidden: fadeStart.hidden,
      }
    })
    // The page itself must not scroll sideways: the block holds the overflow.
    assert.ok(m.pageOverflow <= 1, `page scrolls sideways at ${width}: overflow ${m.pageOverflow}px`)
    // The track ends where the block ends, so a cut column is inside the block.
    assert.ok(
      Math.abs(m.boardRight - m.blockRight) <= 1,
      `track ends at ${m.boardRight}, block at ${m.blockRight} at ${width}`,
    )
    // There is real board to scroll to, and the cue says so.
    assert.ok(m.scrollWidth > m.clientWidth, `no sideways board to scroll at ${width}`)
    assert.equal(m.endHidden, false, `no cue for more board at ${width}`)
    assert.equal(m.startHidden, true, `start cue shown at the beginning at ${width}`)
    // A sliver of the next column is inside the block, so the reader sees a column being cut rather than a
    // column that ends flush with the edge.
    const sliver = m.blockRight - m.nextColLeft
    assert.ok(sliver >= 16, `next column starts ${sliver}px inside the block at ${width}, too little to read as a cut`)

    // Scroll to the far end: the cue swaps sides, and the last column is fully inside the block.
    const after = await page.evaluate(() => {
      const board = document.querySelector('.page-db__board')
      board.scrollLeft = board.scrollWidth
      return new Promise((r) =>
        setTimeout(() => {
          const cols = [...document.querySelectorAll('.page-db__column')]
          const last = cols[cols.length - 1]
          r({
            scrollLeft: board.scrollLeft,
            lastRight: last.getBoundingClientRect().right,
            blockRight: document.querySelector('.page-db').getBoundingClientRect().right,
            endHidden: document.querySelector('.page-db__board-fade[data-side="end"]').hidden,
            startHidden: document.querySelector('.page-db__board-fade[data-side="start"]').hidden,
          })
        }, 250),
      )
    })
    assert.ok(after.scrollLeft > 0, `board did not scroll at ${width}`)
    assert.equal(after.endHidden, true, `end cue still shown at the end at ${width}`)
    assert.equal(after.startHidden, false, `no start cue after scrolling at ${width}`)
    assert.ok(
      after.lastRight <= after.blockRight + 1,
      `last column reaches ${after.lastRight}, past the block ${after.blockRight} at ${width}`,
    )
    console.log(
      `ok ${width}: block right ${Math.round(m.blockRight)}, track right ${Math.round(m.boardRight)}, first column left ${Math.round(m.colLeft)}, scroll ${m.scrollWidth}/${m.clientWidth}, last column right ${Math.round(after.lastRight)}`,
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
