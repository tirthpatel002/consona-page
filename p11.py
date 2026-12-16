p = 'src/database/ui/timelineControls.test.tsx'
s = open(p).read()
old = """    ).toEqual(['Days', 'Weeks', 'Months', 'Quarters', 'Years'])"""
new = """    ).toEqual(['Fittodates', 'Days', 'Weeks', 'Months', 'Quarters', 'Years'])"""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)

p = 'src/database/ui/timelineModel.test.ts'
s = open(p).read()
old = """    expect(fitPx(from, to, 100)).toBe(0.35)"""
new = """    // A very narrow viewport still gets the 240px floor rather than an unreadable scale.
    expect(fitPx(from, to, 100)).toBe(fitPx(from, to, 240))"""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('ok')
