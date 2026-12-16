// Browser flow for the bookmark card and its server route. Run: node e2e/linkPreview.e2e.mjs
import assert from 'node:assert/strict'
import { launch, startServer } from './helpers.mjs'

const SHOTS = process.env.SHOTS || '/tmp/shots'
const server = await startServer()
const browser = await launch()
let failed = false
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.url, { waitUntil: 'networkidle0' })

  // The route itself: a real page, a refused target, and a host that does not resolve.
  const ask = (url) =>
    page.evaluate(async (target) => {
      const answer = await fetch(`/api/link-preview?url=${encodeURIComponent(target)}`)
      return { status: answer.status, body: await answer.json() }
    }, url)

  const good = await ask('https://www.wikipedia.org/')
  assert.equal(good.status, 200)
  assert.equal(good.body.ok, true, 'a real page should preview')
  assert.ok(good.body.title, 'the preview should carry a title')
  assert.ok(good.body.icon, 'the preview should carry an icon')

  const refused = await ask('http://127.0.0.1:5199/')
  assert.equal(refused.body.ok, false)
  assert.equal(refused.body.reason, 'blocked', 'a loopback target must be refused')

  const missing = await ask('https://no-such-host-for-preview.example/')
  assert.equal(missing.body.ok, false)

  // The card in the page, one per state.
  const addBookmark = async (url) => {
    // Start from a paragraph at the end of the page, not from inside the block just added.
    const spot = await page.evaluate(() => {
      const editor = document.querySelector('.ProseMirror')
      const last = [...(editor?.children ?? [])].reverse().find((el) => el.tagName === 'P')
      if (!last) return null
      last.scrollIntoView({ block: 'center' })
      const r = last.getBoundingClientRect()
      return { x: Math.round(r.left + 6), y: Math.round(r.top + r.height / 2) }
    })
    if (!spot) throw new Error('no paragraph to insert after')
    await page.mouse.click(spot.x, spot.y)
    await new Promise((r) => setTimeout(r, 250))
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/bookmark')
    await new Promise((r) => setTimeout(r, 400))
    await page.keyboard.press('Enter')
    await new Promise((r) => setTimeout(r, 400))
    await page.keyboard.type(url)
    await page.keyboard.press('Enter')
    await new Promise((r) => setTimeout(r, 2500))
    await page.keyboard.press('Escape')
    await new Promise((r) => setTimeout(r, 300))
  }
  const cards = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.page-media__bookmark')].map((a) => ({
        title: (a.querySelector('.page-media__bookmark-title')?.textContent ?? '').trim(),
        desc: (a.querySelector('.page-media__bookmark-desc')?.textContent ?? '').trim(),
        url: (a.querySelector('.page-media__bookmark-url')?.textContent ?? '').trim(),
      })),
    )

  await addBookmark('https://www.wikipedia.org/')
  await addBookmark('http://127.0.0.1:5199/')
  await addBookmark('https://no-such-host-for-preview.example/')

  const shown = await cards()
  assert.equal(shown.length, 3, 'three bookmark cards')
  assert.match(shown[0].title, /Wikipedia/, 'the successful card shows the page title')
  assert.ok(shown[0].desc.length > 0, 'the successful card shows the description')
  assert.equal(shown[1].title, '127.0.0.1', 'a refused target falls back to the domain')
  assert.equal(shown[2].title, 'no-such-host-for-preview.example', 'a failed fetch falls back to the domain')

  await page.screenshot({ path: `${SHOTS}/e2e-bookmarks.png` })
  assert.deepEqual(errors, [], 'no page errors')
  console.log('link preview e2e ok', JSON.stringify(shown))
} catch (error) {
  failed = true
  console.error('link preview e2e failed:', error.message)
} finally {
  await browser.close()
  server.stop()
}
process.exit(failed ? 1 : 0)
