p = 'ex/seed.mjs'
s = open(p).read()

if 'SPANS' not in s:
    old = """  view('v_time', 'Quarter timeline', 'timeline', { options: { zoom: 'week', dateProperty: 'target' } }),"""
    new = """  view('v_time', 'Quarter timeline', 'timeline', {
    options: { zoom: 'week', dateProperty: 'target', colourBy: 'status' },
  }),"""
    assert old in s
    s = s.replace(old, new, 1)

    old = """const now = Date.parse('2026-12-15T18:30:00Z')"""
    new = """// Days each project runs for. Undefined keeps it a single date, so the timeline shows both kinds.
const SPANS = [
  11, 7, 6, undefined, 4, undefined, 12, undefined, undefined, 5, 3, undefined, undefined, 6, undefined, 4, 8,
  undefined, undefined, 3, 7, undefined, 5, 6, 4, undefined, undefined, undefined, 2, undefined,
]
const plusDays = (iso, days) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
const now = Date.parse('2026-12-15T18:30:00Z')"""
    assert old in s
    s = s.replace(old, new, 1)

    old = """  values: { title, owner, stage, status, tags, target: { start: target }, budget, approved, brief,"""
    new = """  values: {
    title,
    owner,
    stage,
    status,
    tags,
    target: SPANS[i] ? { start: target, end: plusDays(target, SPANS[i] - 1) } : { start: target },
    budget,
    approved,
    brief,"""
    assert old in s
    s = s.replace(old, new, 1)
    open(p, 'w').write(s)
    print('seed patched')
else:
    print('already patched')
