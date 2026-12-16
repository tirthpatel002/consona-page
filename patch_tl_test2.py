p = 'src/database/ui/timelineControls.test.tsx'
s = open(p).read()
old = """    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent?.trim())).toEqual([
      'Days',
      'Weeks',
      'Months',
      'Quarters',
      'Years',
    ])"""
new = """    // The chosen option carries a tick, so compare the words only.
    expect([...document.querySelectorAll('[role="option"]')].map((o) => o.textContent?.replace(/[^A-Za-z]/g, ''))).toEqual(
      ['Days', 'Weeks', 'Months', 'Quarters', 'Years'],
    )"""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('patched')
