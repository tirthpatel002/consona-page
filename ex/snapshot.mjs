import { writeFileSync, mkdirSync } from 'node:fs'
import { launch, startServer } from '../e2e/helpers.mjs'
const server = await startServer(5241)
const browser = await launch()
const page = await browser.newPage()
const pause = (ms = 400) => new Promise((r) => setTimeout(r, ms))
await page.setViewport({ width: 1100, height: 900 })
await page.goto(server.url, { waitUntil: 'networkidle0' })
await page.waitForSelector('.ProseMirror')
await pause(1200)
const out = await page.evaluate(() => {
  const css = [...document.styleSheets]
    .map((sheet) => {
      try {
        return [...sheet.cssRules].map((r) => r.cssText).join('\n')
      } catch {
        return ''
      }
    })
    .join('\n')
  const doc = document.querySelector('.page-document')
  return { css, html: doc ? doc.outerHTML : '' }
})
mkdirSync('/tmp/probe/ex/out', { recursive: true })
writeFileSync('/tmp/probe/ex/out/captured.json', JSON.stringify(out))
console.log('html', out.html.length, 'css', out.css.length)
await browser.close()
server.stop()
