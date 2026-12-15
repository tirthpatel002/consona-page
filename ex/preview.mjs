import puppeteer from 'puppeteer-core'
const url = process.argv[2]
const out = process.argv[3]
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1100, height: 1400 } })
const page = await browser.newPage()
await page.goto(url, { waitUntil: 'networkidle0' })
await new Promise((r) => setTimeout(r, 2500))
const info = await page.evaluate(() => ({
  h1: document.querySelector('.captured-page h1')?.textContent ?? null,
  blocks: document.querySelectorAll('.captured-page .ProseMirror > *').length,
  table: document.querySelectorAll('.captured-page table').length,
  callout: document.querySelectorAll('.captured-page .page-callout, .captured-page [data-block-type="callout"]').length,
  height: document.body.scrollHeight,
}))
console.log(JSON.stringify(info))
await page.screenshot({ path: out })
await browser.close()
