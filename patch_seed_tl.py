p = 'ex/seed.mjs'
s = open(p).read()
if 'view-timeline-phone' not in s:
    anchor = "  await page.setViewport({ width: 390, height: 844 })\n  await pause(500)\n  const diag = await page.evaluate(() => {"
    add = """  for (const [width, height, tag] of [
    [390, 844, 'phone'],
    [768, 1024, 'tablet'],
    [1280, 900, 'desktop-v2'],
  ]) {
    await page.setViewport({ width, height })
    await pause(600)
    await page.evaluate((label) => {
      const tab = [...document.querySelectorAll('button, [role="tab"]')].find((el) => el.textContent.trim() === label)
      tab?.click()
    }, 'Quarter timeline')
    await pause(900)
    await page.evaluate(() => {
      document.querySelector('.page-db__timeline')?.scrollIntoView({ block: 'start' })
    })
    await pause(400)
    await shot(`view-timeline-${tag}`)
  }
"""
    assert anchor in s
    s = s.replace(anchor, add + anchor, 1)
    open(p, 'w').write(s)
    print('patched')
else:
    print('already there')
