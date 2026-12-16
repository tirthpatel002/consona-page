import re

p = 'src/database/ui/timelineControls.test.tsx'
s = open(p).read()

old_helper = 'const zoomSelect = (el: HTMLElement) => q(el, \'select[aria-label="Timeline zoom"]\') as HTMLSelectElement | null'
new_helper = '''/** The zoom picker is the app's own listbox: open the trigger, then click the option by name. */
async function pickZoom(el: HTMLElement, label: string) {
  act(() => q(el, '[aria-label="Timeline zoom"]')?.click())
  await settle()
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.textContent?.trim() === label,
  )
  act(() => option?.click())
  await settle()
}'''
s = s.replace(old_helper, new_helper, 1)

start = s.index("  it('offers every zoom level in one picker and saves the one picked'")
end = s.index("  it('labels the axis at the widest zoom")
new_test = '''  it('offers every zoom level in one picker and saves the one picked', async () => {
    const { el, store, unmount } = await setupTimeline()
    const trigger = q(el, '[aria-label="Timeline zoom"]')
    expect(trigger).not.toBeNull()
    expect(trigger?.textContent).toContain('Weeks')
    act(() => trigger?.click())
    await settle()
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent?.trim())).toEqual([
      'Days',
      'Weeks',
      'Months',
      'Quarters',
      'Years',
    ])
    act(() => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    await settle()
    expect(q(el, '.page-db__timeline')?.getAttribute('data-zoom')).toBe('week')
    await pickZoom(el, 'Quarters')
    expect(q(el, '.page-db__timeline')?.getAttribute('data-zoom')).toBe('quarter')
    const view = (await store.getDatabase('d1'))?.schema.views.find((v) => v.id === 'tl')
    expect(view?.options['zoom']).toBe('quarter')
    unmount()
  })

'''
s = s[:start] + new_test + s[end:]

old_pick = '''    const weekly = labels().length
    const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set
    const select = zoomSelect(el)
    act(() => {
      set?.call(select, 'year')
      select?.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()'''
s = s.replace(old_pick, '''    const weekly = labels().length
    await pickZoom(el, 'Years')''', 1)

open(p, 'w').write(s)
print('patched')
