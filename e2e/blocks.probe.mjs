// Read-only behaviour probe for the block editor. Prints what the editor actually does so the
// parity audit can compare it with the reference product instead of guessing.
// Run: node e2e/parity.probe.mjs
import { launch, startServer } from './helpers.mjs'

const SHOTS = process.env.SHOTS || '/tmp/shots-parity'
const server = await startServer(5211)
const browser = await launch()
const log = (step, detail) => console.log(JSON.stringify({ step, detail }))
const pause = (ms = 250) => new Promise((r) => setTimeout(r, ms))
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

const outline = () =>
  page.evaluate(() =>
    [...(document.querySelector('.ProseMirror')?.children ?? [])].map((el) => ({
      tag: el.tagName.toLowerCase(),
      cls: String(el.className || '')
        .split(' ')
        .filter((c) => c && !c.startsWith('ProseMirror'))
        .slice(0, 2)
        .join(' '),
      text: (el.textContent || '').trim().slice(0, 32),
    })),
  )
const tail = async (n = 4) => (await outline()).slice(-n)
const type = async (text) => {
  await page.keyboard.type(text, { delay: 12 })
  await pause(200)
}
const enter = async () => {
  await page.keyboard.press('Enter')
  await pause(160)
}
const focusEnd = async () => {
  await page.click('.ProseMirror')
  await page.keyboard.down('Control')
  await page.keyboard.press('End')
  await page.keyboard.up('Control')
  await pause(120)
}

try {
  await page.goto(server.url, { waitUntil: 'networkidle0' })
  await page.evaluate(async () => {
    localStorage.clear()
    const dbs = await indexedDB.databases()
    await Promise.all(
      dbs.map(
        (d) =>
          new Promise((resolve) => {
            const req = indexedDB.deleteDatabase(d.name)
            req.onsuccess = req.onerror = req.onblocked = () => resolve(null)
          }),
      ),
    )
  })
  await page.reload({ waitUntil: 'networkidle0' })
  await page.waitForSelector('.ProseMirror')
  await pause(700)
  log('page outline at load', (await outline()).slice(0, 8))
  await page.screenshot({ path: `${SHOTS}/blocks-0-load.png`, fullPage: false })

  await focusEnd()
  await enter()

  // 1. Markdown heading, Enter, body text.
  await type('# Heading One')
  log('markdown "# "', await tail(2))
  await enter()
  await type('Body text')
  log('Enter at the end of a heading', await tail(3))

  // 2. Bullet list, then Enter twice on an empty item.
  await enter()
  await type('- item one')
  await enter()
  await type('item two')
  await enter()
  await enter()
  await type('after the list')
  log('bullet list and leaving it', await tail(4))
  await page.screenshot({ path: `${SHOTS}/blocks-1-lists.png` })

  // 3. To-do: markdown, click the box, then Ctrl+Enter.
  await enter()
  await type('[] todo one')
  await enter()
  await type('todo two')
  log('todos', await tail(3))
  const box = await page.$('.ProseMirror input[type="checkbox"]')
  if (box) {
    await box.click()
    await pause(250)
  }
  log(
    'after clicking a todo checkbox',
    await page.evaluate(() =>
      [...document.querySelectorAll('.ProseMirror input[type="checkbox"]')].map((b) => b.checked),
    ),
  )
  await page.keyboard.down('Control')
  await page.keyboard.press('Enter')
  await page.keyboard.up('Control')
  await pause(300)
  log(
    'after Ctrl+Enter on a todo',
    await page.evaluate(() =>
      [...document.querySelectorAll('.ProseMirror input[type="checkbox"]')].map((b) => b.checked),
    ),
  )
  await page.screenshot({ path: `${SHOTS}/blocks-2-todos.png` })

  // 4. Quote and code.
  await enter()
  await type('> quoted line')
  log('markdown "> "', await tail(2))
  await enter()
  await enter()
  await type('```')
  await type('const a = 1')
  log('markdown code fence', await tail(2))
  await page.screenshot({ path: `${SHOTS}/blocks-3-quote-code.png` })

  // 5. The slash menu, with its own DOM shape.
  await enter()
  await enter()
  await type('/')
  await pause(500)
  const slash = await page.evaluate(() => {
    const popup = document.querySelector('[class*="slash"], [role="listbox"], [class*="menu"]')
    return {
      popupClass: popup?.className ?? null,
      items: [...document.querySelectorAll('[class*="slash"] li, [class*="slash"] button, [role="option"]')].map((el) =>
        (el.textContent || '').trim(),
      ),
    }
  })
  log('slash menu', slash)
  await page.screenshot({ path: `${SHOTS}/blocks-4-slash.png` })
  await type('tod')
  await pause(300)
  log(
    'slash menu filtered by "tod"',
    await page.evaluate(() =>
      [...document.querySelectorAll('[class*="slash"] li, [class*="slash"] button, [role="option"]')].map((el) =>
        (el.textContent || '').trim(),
      ),
    ),
  )
  await page.keyboard.press('Escape')
  await pause(200)
  await page.keyboard.press('Escape')

  // 6. Callout and toggle from the slash menu.
  await page.keyboard.press('Backspace')
  await pause(150)
  await type('/callout')
  await pause(400)
  await page.keyboard.press('Enter')
  await pause(400)
  await type('callout body')
  log('callout', await tail(2))
  await enter()
  await type('/toggle')
  await pause(400)
  await page.keyboard.press('Enter')
  await pause(400)
  await type('toggle body')
  log('toggle', await tail(2))
  await page.screenshot({ path: `${SHOTS}/blocks-5-callout-toggle.png` })

  // 7. Tab and Shift+Tab on a list item.
  await enter()
  await enter()
  await type('- parent')
  await enter()
  await type('child')
  await page.keyboard.press('Tab')
  await pause(250)
  log('Tab on a list item', await tail(2))
  await page.keyboard.down('Shift')
  await page.keyboard.press('Tab')
  await page.keyboard.up('Shift')
  await pause(250)
  log('Shift+Tab on a list item', await tail(2))

  // 8. The block handle and its menu.
  await page.hover('.ProseMirror > p:last-of-type')
  await pause(500)
  const handles = await page.evaluate(() =>
    [...document.querySelectorAll('[class*="handle"], [class*="gutter"], [aria-label*="block" i]')].map((el) => ({
      cls: String(el.className || '').slice(0, 60),
      label: el.getAttribute('aria-label'),
      tag: el.tagName.toLowerCase(),
    })),
  )
  log('hover handles', handles)
  const handleButton = await page.$('[class*="handle"] button, button[class*="handle"], [aria-label*="block" i]')
  if (handleButton) {
    await handleButton.click()
    await pause(400)
    log(
      'block menu items',
      await page.evaluate(() =>
        [...document.querySelectorAll('[role="menuitem"], [role="menu"] button')].map((el) =>
          (el.textContent || '').trim(),
        ),
      ),
    )
    await page.screenshot({ path: `${SHOTS}/blocks-6-handle-menu.png` })
    await page.keyboard.press('Escape')
  }

  // 9. Backspace at the start of a paragraph that follows a list.
  await enter()
  await type('orphan line')
  await page.keyboard.press('Home')
  await page.keyboard.press('Backspace')
  await pause(300)
  log('Backspace at the start of a block', await tail(3))
  await page.screenshot({ path: `${SHOTS}/blocks-7-backspace.png` })

  log('page errors', errors)
} catch (error) {
  log('probe failed', String(error && error.stack ? error.stack : error))
} finally {
  await browser.close()
  server.stop()
}
