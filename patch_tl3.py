p = 'src/database/ui/timeline.tsx'
s = open(p).read()

guard = "  if (!dateProp) return <p className=\"page-db__muted\">Add a date property to use the timeline.</p>\n"
assert guard in s

old_after = """  const px = PX_PER_DAY[zoom]
  const bars = barsOf(rows, dateProp.id)
  const today = dayOf(new Date(now).toISOString())
  const { from, to } = axisRange(bars, today)
"""
new_after = """  const { from, to } = axisRange(bars, today)
"""
assert old_after in s
s = s.replace(old_after, new_after, 1)

old_open = """  // Open on the first project rather than on the empty weeks before it.
  const openAt = openingScrollLeft(from, bars, today, px)
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollLeft = openAt
  }, [openAt])
"""
assert old_open in s
s = s.replace(old_open, "", 1)

before_guard = """  // Hooks stay above the early return; these are safe to compute without a date property.
  const px = PX_PER_DAY[zoom]
  const bars = dateProp ? barsOf(rows, dateProp.id) : []
  const today = dayOf(new Date(now).toISOString())
  // Open on the first project rather than on the empty weeks before it.
  const openAt = openingScrollLeft(fromOf(bars, today), bars, today, px)
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollLeft = openAt
  }, [openAt])

"""
s = s.replace(guard, before_guard + guard, 1)

# fromOf: small local helper so the hook does not depend on the axis range computed below.
s = s.replace("""  const openAt = openingScrollLeft(fromOf(bars, today), bars, today, px)""",
"""  const openAt = openingScrollLeft(axisRange(bars, today).from, bars, today, px)""", 1)
open(p, 'w').write(s)
print('patched')
