// Browser flow for the database block. Run: node e2e/database.e2e.mjs (starts its own dev server).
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

  // Insert a database block from the slash menu at the end of the page.
  await page.click('.ProseMirror')
  await page.keyboard.down('Control')
  await page.keyboard.press('End')
  await page.keyboard.up('Control')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/Database')
  await new Promise((r) => setTimeout(r, 400))
  await page.screenshot({ path: `${SHOTS}/db-slash.png` })
  await page.keyboard.press('Enter')
  await page.waitForSelector('.page-db[data-database]', { timeout: 10000 })
  await page.waitForSelector('.page-db__table')
  await page.screenshot({ path: `${SHOTS}/db-empty.png` })

  const db = '.page-db'
  const addView = async (layout) => {
    const item = `[aria-label="Add ${layout} view"]`
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.keyboard.press('Escape')
      await new Promise((r) => setTimeout(r, 250))
      await page.$eval('[aria-label="Add a view"]', (el) => el.scrollIntoView({ block: 'center' }))
      await page.click('[aria-label="Add a view"]')
      try {
        await page.waitForSelector(item, { timeout: 4000 })
        break
      } catch (e) {
        if (attempt === 2) {
          await page.screenshot({ path: `${SHOTS}/debug.png` })
          throw e
        }
      }
    }
    await page.click(item)
  }
  const click = async (sel) => {
    await page.waitForSelector(sel)
    await page.click(sel)
  }
  // Styled Select: open the trigger button, then click the option in the portaled listbox.
  const selPick = async (triggerSel, value) => {
    await page.waitForSelector(triggerSel)
    await page.click(triggerSel)
    await page.waitForSelector('[role="listbox"]')
    await page.click(`[role="option"][data-value="${value}"]`)
  }
  const selPickText = async (triggerSel, text) => {
    await page.waitForSelector(triggerSel)
    await page.click(triggerSel)
    await page.waitForSelector('[role="listbox"]')
    await page.evaluate(
      (t) => [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent.trim() === t)?.click(),
      text,
    )
  }
  // Properties: add a number, a select and a checkbox.
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__toolbar button')]
      .find((b) => (b.title || b.textContent).startsWith('Properties'))
      .click(),
  )
  const addProp = async (name, type) => {
    await page.type('[aria-label="New property name"]', name)
    await selPick('[aria-label="New property type"]', type)
    await page.focus('[aria-label="New property name"]')
    await page.keyboard.press('Enter')
    await page.waitForFunction((n) => document.querySelector(`.page-db__prop[data-prop="${n}"]`), {}, name)
  }
  await addProp('Points', 'number')
  await addProp('State', 'select')
  await addProp('Done', 'checkbox')
  await page.type('[aria-label="Add option to State"]', 'Open')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('.page-db__prop-options .page-db__chip'))
  await page.type('[aria-label="Add option to State"]', 'Shut')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelectorAll('.page-db__prop-options .page-db__chip').length === 2)

  // Rows.
  const newRow = async (title, points, state) => {
    const before = await page.$$eval('.page-db__row', (r) => r.length)
    await page.evaluate(() =>
      [...document.querySelectorAll('.page-db__toolbar button')].find((b) => b.textContent === 'New').click(),
    )
    await page.waitForFunction((n) => document.querySelectorAll('.page-db__row').length === n + 1, {}, before)
    const row = (await page.$$('.page-db__row'))[before]
    const title$ = await row.$('[aria-label="Name"]')
    await title$.type(title)
    await page.keyboard.press('Enter')
    const pts = await row.$('[aria-label="Points"]')
    await pts.type(String(points))
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    const sel = await row.$('button[aria-label="State"]')
    await sel.click()
    await page.waitForSelector(`[data-option-id="${state}"]`)
    await page.click(`[data-option-id="${state}"]`)
    await new Promise((r) => setTimeout(r, 150))
  }
  const stateIds = async () => {
    await page.keyboard.press('Escape')
    await page.click('.page-db__row button[aria-label="State"]')
    await page.waitForSelector('[data-option-id]')
    await new Promise((r) => setTimeout(r, 400))
    await page.screenshot({ path: `${SHOTS}/db-tag-picker.png` })
    const ids = await page.$$eval('[data-option-id]', (els) => els.map((e) => e.getAttribute('data-option-id')))
    await page.keyboard.press('Escape')
    return ids
  }
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__toolbar button')].find((b) => b.textContent === 'New').click(),
  )
  await page.waitForSelector('.page-db__row')
  const [open, shut] = await stateIds()
  assert.ok(open && shut, 'state options present')
  await page.evaluate(() => document.querySelector('.page-db__row [aria-label="Delete row"]').click())
  await page.waitForFunction(() => !document.querySelector('.page-db__row'))
  await newRow('Write docs', 5, open)
  await newRow('Fix bug', 8, shut)
  await newRow('Ship it', 2, open)
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(await page.$$eval('.page-db__row', (r) => r.length), 3)
  await page.screenshot({ path: `${SHOTS}/db-rows.png` })

  // Reload keeps everything.
  await page.reload({ waitUntil: 'networkidle0' })
  await page.waitForSelector('.page-db__row')
  const titles = await page.$$eval('.page-db__row [aria-label="Name"]', (els) => els.map((e) => e.value))
  assert.deepEqual(titles, ['Write docs', 'Fix bug', 'Ship it'])

  // Sort by Points descending (session overlay).
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__toolbar button')]
      .find((b) => (b.title || b.textContent).startsWith('Sort'))
      .click(),
  )
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__pop-card button')].find((b) => b.textContent.includes('Add sort')).click(),
  )
  await page.waitForSelector('[aria-label="Sort property"]')
  await selPickText('[aria-label="Sort property"]', 'Points')
  await selPick('[aria-label="Sort direction"]', 'desc')
  await new Promise((r) => setTimeout(r, 200))
  const sorted = await page.$$eval('.page-db__row [aria-label="Name"]', (els) => els.map((e) => e.value))
  assert.deepEqual(sorted, ['Fix bug', 'Write docs', 'Ship it'])

  // Filter State is Open.
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__toolbar button')]
      .find((b) => (b.title || b.textContent).startsWith('Filter'))
      .click(),
  )
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__pop-card button')]
      .find((b) => b.textContent.includes('Add filter'))
      .click(),
  )
  await page.waitForSelector('[aria-label="Operator"]')
  await selPickText('[aria-label="Property"]', 'State')
  await selPick('[aria-label="Value"]', open)
  await new Promise((r) => setTimeout(r, 200))
  const filtered = await page.$$eval('.page-db__row [aria-label="Name"]', (els) => els.map((e) => e.value))
  assert.deepEqual(filtered, ['Write docs', 'Ship it'])
  await page.screenshot({ path: `${SHOTS}/db-filter-sort.png` })

  await page.keyboard.press('Escape')
  // Calculation: sum of Points over the filtered rows (5 + 2).
  await selPick('[aria-label="Calculate Points"]', 'sum')
  await page.waitForFunction(() => document.querySelector('.page-db__calc-value')?.textContent === '7')

  // Open a row in the side peek, edit, close.
  await page.click('.page-db__row .page-db__open')
  await page.waitForSelector('.page-db__peek--side')
  await page.screenshot({ path: `${SHOTS}/db-peek-side.png` })
  await page.click('.page-db__peek-modes button:nth-child(2)')
  await page.waitForSelector('.page-db__peek--center')
  await page.screenshot({ path: `${SHOTS}/db-peek-center.png` })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.page-db__peek'))

  // The row body is a page: write in it, reload, reopen the row.
  await page.click('.page-db__row .page-db__open')
  await page.waitForSelector('.page-db__peek-page .ProseMirror')
  await page.click('.page-db__peek-page .ProseMirror')
  await page.keyboard.type('Notes for the docs row')
  await new Promise((r) => setTimeout(r, 2500))
  await page.screenshot({ path: `${SHOTS}/db-peek-body.png` })
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.page-db__peek'))
  await page.reload({ waitUntil: 'networkidle0' })
  await page.waitForSelector('.page-db__row .page-db__open')
  await page.click('.page-db__row .page-db__open')
  await page.waitForFunction(() =>
    document.querySelector('.page-db__peek-page .ProseMirror')?.textContent.includes('Notes for the docs row'),
  )
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.page-db__peek'))

  // Lock: schema controls are disabled, rows still editable.
  await page.click('.page-db__lock')
  await page.waitForSelector('.page-db__lock[aria-pressed="true"]')
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__toolbar button')]
      .find((b) => (b.title || b.textContent).startsWith('Properties'))
      .click(),
  )
  await page.waitForSelector('[aria-label="Rename Points"]')
  assert.equal(await page.$eval('[aria-label="Rename Points"]', (e) => e.disabled), true)
  assert.equal(await page.$eval('.page-db__row [aria-label="Points"]', (e) => e.disabled), false)
  await page.screenshot({ path: `${SHOTS}/db-locked.png` })

  // List view.
  await page.keyboard.press('Escape')
  await page.click('.page-db__lock')
  await page.waitForSelector('.page-db__lock[aria-pressed="false"]')
  await addView('list')
  await page.waitForSelector('.page-db__list')
  await page.screenshot({ path: `${SHOTS}/db-list.png` })

  // Formula property: worked out, read-only.
  await page.evaluate(() => {
    if (document.querySelector('[aria-label="New property name"]')) return
    ;[...document.querySelectorAll('.page-db__toolbar button')]
      .find((b) => (b.title || b.textContent).startsWith('Properties'))
      .click()
  })
  await page.waitForSelector('[aria-label="New property name"]', { timeout: 4000 }).catch(async () => {
    await page.screenshot({ path: `${SHOTS}/debug.png` })
    throw new Error('no property form')
  })
  await page.type('[aria-label="New property name"]', 'Double')
  await selPick('[aria-label="New property type"]', 'formula')
  await page.waitForSelector('[aria-label="Formula"]')
  await page.type('[aria-label="Formula"]', 'prop("Points") * 2')
  await selPick('[aria-label="Formula result"]', 'number')
  await page.focus('[aria-label="Formula"]')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('.page-db__prop[data-prop="Double"]'))

  // Board grouped by State; move a card with its picker; the change survives a reload.
  await addView('board')
  await page.waitForSelector('.page-db__board')
  await page.waitForSelector('.page-db__card')
  const colTitles = async () =>
    page.$$eval('.page-db__column', (cols) =>
      cols.map((c) => [
        c.getAttribute('data-group'),
        [...c.querySelectorAll('.page-db__card-title')].map((t) => t.textContent),
      ]),
    )
  let cols = await colTitles()
  assert.ok(cols.find((c) => c[0] === open)[1].includes('Write docs'))
  await page.screenshot({ path: `${SHOTS}/db-board.png` })
  await selPick('[aria-label="Move Write docs"]', shut)
  await page.waitForFunction(
    (k) =>
      [...document.querySelectorAll(`.page-db__column[data-group="${k}"] .page-db__card-title`)].some(
        (t) => t.textContent === 'Write docs',
      ),
    {},
    shut,
  )
  await page.reload({ waitUntil: 'networkidle0' })
  await page.waitForSelector('.page-db__tab')
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__tab')]
      .find((t) => t.textContent === 'Board View' || t.textContent.startsWith('Board'))
      ?.click(),
  )
  await page.waitForSelector('.page-db__board')
  cols = await colTitles()
  assert.ok(cols.find((c) => c[0] === shut)[1].includes('Write docs'), 'card stays moved after reload')
  await page.screenshot({ path: `${SHOTS}/db-board-moved.png` })

  // Gallery view.
  await addView('gallery')
  await page.waitForSelector('.page-db__gallery')
  await page.screenshot({ path: `${SHOTS}/db-gallery.png` })

  // Calendar: needs a date property; add one, then create an item on a day and drop it on another day.
  await page.evaluate(() => {
    if (document.querySelector('[aria-label="New property name"]')) return
    ;[...document.querySelectorAll('.page-db__toolbar button')]
      .find((b) => (b.title || b.textContent).startsWith('Properties'))
      .click()
  })
  await page.waitForSelector('[aria-label="New property name"]')
  await page.type('[aria-label="New property name"]', 'Due')
  await selPick('[aria-label="New property type"]', 'date')
  await page.focus('[aria-label="New property name"]')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.querySelector('.page-db__prop[data-prop="Due"]'))
  await addView('calendar')
  await page.waitForSelector('.page-db__cal-grid')
  const todayCell = await page.$eval('.page-db__cal-day.is-today', (e) => e.getAttribute('data-day'))
  await page.hover('.page-db__cal-day.is-today')
  await page.click(`[aria-label="New on ${todayCell}"]`)
  await page.waitForFunction(
    (d) => document.querySelector(`.page-db__cal-day[data-day="${d}"] .page-db__cal-item`),
    {},
    todayCell,
  )
  const otherCell = await page.$$eval(
    '.page-db__cal-day:not(.is-outside)',
    (els, d) => els.map((e) => e.getAttribute('data-day')).find((x) => x !== d),
    todayCell,
  )
  await page.evaluate(
    (from, to) => {
      const item = document.querySelector(`.page-db__cal-day[data-day="${from}"] .page-db__cal-item`)
      const target = document.querySelector(`.page-db__cal-day[data-day="${to}"]`)
      const dt = new DataTransfer()
      item.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }))
      target.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }))
      target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    },
    todayCell,
    otherCell,
  )
  await page.waitForFunction(
    (d) => document.querySelector(`.page-db__cal-day[data-day="${d}"] .page-db__cal-item`),
    {},
    otherCell,
  )
  await page.screenshot({ path: `${SHOTS}/db-calendar.png` })
  // Proof shot: the styled date picker on an undated row in the No date list.
  await page.evaluate(() => {
    const btn = document.querySelector('button[aria-label^="Set date for"]')
    if (btn) btn.click()
  })
  const datePop = await page.waitForSelector('.page-db__datepop', { timeout: 3000 }).catch(() => null)
  if (datePop) {
    await new Promise((r) => setTimeout(r, 200))
    await page.screenshot({ path: `${SHOTS}/db-datepop.png` })
    await page.keyboard.press('Escape')
  }
  await page.reload({ waitUntil: 'networkidle0' })
  await page.waitForSelector('.page-db__tab')
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__tab')].find((t) => t.textContent.startsWith('Calendar'))?.click(),
  )
  await page.waitForFunction(
    (d) => document.querySelector(`.page-db__cal-day[data-day="${d}"] .page-db__cal-item`),
    {},
    otherCell,
  )

  // Timeline: the row dated in the calendar shows as a bar; dragging it moves the date.
  await addView('timeline')
  await page.waitForSelector('.page-db__tl-bar')
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__tl-head button, .page-db__cal-head button')]
      .find((b) => b.textContent === 'Day')
      ?.click(),
  )
  await page.waitForFunction(() => document.querySelector('.page-db__timeline')?.getAttribute('data-zoom') === 'day')
  const barBox = async () => await (await page.$('.page-db__tl-bar')).boundingBox()
  const before = await barBox()
  const beforeLeft = await page.$eval('.page-db__tl-bar', (e) => parseFloat(e.style.left))
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await new Promise((r) => setTimeout(r, 100))
  await page.mouse.move(before.x + before.width / 2 + 40 * 3, before.y + before.height / 2, { steps: 15 })
  await new Promise((r) => setTimeout(r, 100))
  await page.mouse.up()
  await new Promise((r) => setTimeout(r, 400))
  const leftOf = () => page.$eval('.page-db__tl-bar', (e) => parseFloat(e.style.left))
  assert.equal((await leftOf()) - beforeLeft, 120, 'bar moved right by three days')
  await page.screenshot({ path: `${SHOTS}/db-timeline.png` })

  const selectByText = selPickText
  const toolbarClick = async (startsWith) => {
    await page.evaluate(
      (s) =>
        [...document.querySelectorAll('.page-db__toolbar button')]
          .find((b) => (b.title || b.textContent).startsWith(s))
          ?.click(),
      startsWith,
    )
  }

  // Place property and a place value on a row (the demo host has no geocoder, so no coordinates).
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__tab')].find((t) => t.textContent.startsWith('Table'))?.click(),
  )
  await page.waitForSelector('.page-db__row')
  await page.evaluate(() => {
    if (document.querySelector('[aria-label="New property name"]')) return
    ;[...document.querySelectorAll('.page-db__toolbar button')]
      .find((b) => (b.title || b.textContent).startsWith('Properties'))
      .click()
  })
  await page.waitForSelector('[aria-label="New property name"]')
  await addProp('Place', 'place')
  const cities = ['Paris', 'Tokyo', 'New York']
  for (const [i, city] of cities.entries()) {
    const cell = (await page.$$('.page-db__row [aria-label="Place"]'))[i]
    await cell.type(city)
    await page.keyboard.press('Enter')
    await new Promise((r) => setTimeout(r, 300))
    await page.evaluate((idx) => {
      const find = [...document.querySelectorAll('.page-db__row')][idx].querySelector(
        '.page-db__place .page-db__link-btn',
      )
      find.click()
    }, i)
    await page.waitForFunction(
      (idx) => [...document.querySelectorAll('.page-db__row')][idx].querySelector('button[aria-label^="Matches for"]'),
      {},
      i,
    )
    await page.evaluate((idx) => {
      ;[...document.querySelectorAll('.page-db__row')][idx].querySelector('button[aria-label^="Matches for"]').click()
    }, i)
    await page.waitForSelector('[role="listbox"]')
    await page.evaluate(() => document.querySelectorAll('[role="option"]')[1].click())
    await new Promise((r) => setTimeout(r, 300))
  }

  // Chart view: bars grouped by State, summing Points.
  await addView('chart')
  await page.waitForSelector('.page-db__chart')
  await toolbarClick('Group')
  await page.waitForSelector('[aria-label="Group by"]')
  await selectByText('[aria-label="Group by"]', 'State')
  await page.waitForFunction(() => document.querySelectorAll('.page-db__bar').length >= 2)
  await selectByText('[aria-label="Chart value property"]', 'Points')
  await page.waitForFunction(() => document.querySelectorAll('.page-db__bar').length >= 2)
  await page.keyboard.press('Escape')
  await new Promise((r) => setTimeout(r, 700))
  await page.screenshot({ path: `${SHOTS}/db-chart.png` })
  const hoverOn = async (sel) => {
    const r = await page.evaluate((q) => {
      const boxes = [...document.querySelectorAll(q)].map((el) => el.getBoundingClientRect())
      const b = boxes.sort((a, c) => c.width * c.height - a.width * a.height)[0]
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }, sel)
    await page.mouse.move(r.x - 5, r.y - 5)
    await page.mouse.move(r.x, r.y)
  }
  await hoverOn('.page-db__chart-svg .page-db__bar')
  await page.waitForSelector('.page-db__chart-tip', { timeout: 4000 }).catch(async (e) => {
    await page.screenshot({ path: `${SHOTS}/debug.png` })
    throw e
  })
  await new Promise((r) => setTimeout(r, 300))
  await page.screenshot({ path: `${SHOTS}/db-chart-tooltip.png` })
  // Proof shot: the styled Chart type select with its floating card open.
  await page.click('[aria-label="Chart type"]')
  await page.waitForSelector('[role="listbox"]')
  await new Promise((r) => setTimeout(r, 200))
  await page.screenshot({ path: `${SHOTS}/db-select-open.png` })
  await page.keyboard.press('Escape')
  await selectByText('[aria-label="Chart type"]', 'Donut')
  await page.waitForSelector('.page-db__slice')
  const sp = await page.evaluate(() => {
    const path = [...document.querySelectorAll('.page-db__slice')].sort(
      (a, c) => c.getBBox().width * c.getBBox().height - a.getBBox().width * a.getBBox().height,
    )[0]
    const m = path.ownerSVGElement.getScreenCTM()
    const at = (x, y) => new DOMPoint(x, y).matrixTransform(m)
    const p = path.getPointAtLength(path.getTotalLength() * 0.06)
    const e = at(p.x, p.y)
    const c = at(130, 110)
    const d = Math.hypot(c.x - e.x, c.y - e.y)
    return { x: e.x + ((c.x - e.x) / d) * 8, y: e.y + ((c.y - e.y) / d) * 8 }
  })
  await page.mouse.move(sp.x - 3, sp.y - 3)
  await page.mouse.move(sp.x, sp.y)
  await page.waitForSelector('.page-db__chart-tip')
  await new Promise((r) => setTimeout(r, 300))
  await page.screenshot({ path: `${SHOTS}/db-chart-donut.png` })

  // Map view: the place without coordinates is listed.
  await addView('map')
  await page.waitForSelector('.page-db__map')
  await page.waitForFunction(() => document.querySelectorAll('.page-db__pin').length === 3)
  await page.$eval('.page-db__map-svg', (el) => el.scrollIntoView({ block: 'center' }))
  await new Promise((r) => setTimeout(r, 300))
  await page.screenshot({ path: `${SHOTS}/db-map.png` })

  // Form view: a submission becomes a row.
  await addView('form')
  await page.waitForSelector('.page-db__form form')
  await page.type('[aria-label="Name answer"]', 'Form response row')
  await page.type('[aria-label="Points answer"]', '4')
  await page.click('.page-db__form-submit')
  await page.waitForSelector('.page-db__form-sent')
  await page.screenshot({ path: `${SHOTS}/db-form-sent.png` })
  await page.evaluate(() =>
    [...document.querySelectorAll('.page-db__tab')].find((t) => t.textContent.startsWith('Table'))?.click(),
  )
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.page-db__row [aria-label="Name"]')].some((i) => i.value === 'Form response row'),
  )

  // Dashboard view: a widget on this database, resized.
  await addView('dashboard')
  await page.waitForSelector('.page-db__dash')
  await page.evaluate(() =>
    [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Edit dashboard')?.click(),
  )
  await page.waitForSelector('[aria-label="Add a widget"]')
  await page.click('[aria-label="Add a widget"]')
  await page.waitForSelector('[role="listbox"]')
  await page.evaluate(() =>
    [...document.querySelectorAll('[role="option"]')].find((o) => o.getAttribute('data-value') !== '')?.click(),
  )
  await page.waitForSelector('.page-db__dash-widget .page-db__row')
  await selPick('[aria-label^="Widget height for"]', 'tall')
  await new Promise((r) => setTimeout(r, 300))
  await page.screenshot({ path: `${SHOTS}/db-dashboard.png` })

  // In-editor blocks added in Phase 7: table of contents and template button, from the Insert block menu.
  const insertBlock = async (label) => {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.click('button[aria-label="Insert block"]')
    await page.waitForSelector('.page-insert-menu__item')
    await page.screenshot({ path: `${SHOTS}/editor-insert-menu.png` })
    await page.evaluate((text) => {
      const item = [...document.querySelectorAll('.page-insert-menu__item')].find(
        (b) => b.querySelector('span')?.textContent.trim() === text,
      )
      item.click()
    }, label)
  }
  await insertBlock('Table of contents')
  await page.waitForSelector('.page-toc')
  await insertBlock('Template button')
  await page.waitForSelector('.page-tplbtn__button')
  await new Promise((r) => setTimeout(r, 300))
  await page.screenshot({ path: `${SHOTS}/blocks-toc-button.png` })
  assert.deepEqual(errors, [])
  console.log('database e2e: ok')
} catch (error) {
  failed = true
  console.error(error)
} finally {
  await browser.close()
  server.stop()
  process.exit(failed ? 1 : 0)
}
