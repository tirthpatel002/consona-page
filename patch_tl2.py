import re

# 1. Model: opening scroll position.
p = 'src/database/ui/timelineModel.ts'
s = open(p).read()
anchor = "/** Where the scroll container has to sit so `today` is in view: a third in from the left edge. */"
add = '''/**
 * Where the timeline opens: on the first project, not on the empty weeks before it. With no dated rows it
 * opens on today. A little margin keeps the first bar off the very edge.
 */
export function openingScrollLeft(
  from: number,
  bars: readonly Bar[],
  today: number,
  pxPerDay: number,
): number {
  const first = bars.reduce<number | null>((min, b) => (min === null || b.start < min ? b.start : min), null)
  const day = first ?? today
  return Math.max(0, Math.round((day - from) * pxPerDay) - 8)
}

'''
assert anchor in s
s = s.replace(anchor, add + anchor, 1)
open(p, 'w').write(s)

# 2. View: open scrolled to the first project, and let a narrow bar's label sit beside it.
p = 'src/database/ui/timeline.tsx'
s = open(p).read()
s = s.replace("""  monthTicks,
  todayScrollLeft,""", """  monthTicks,
  openingScrollLeft,
  todayScrollLeft,""", 1)

s = s.replace("""import { useRef, useState } from 'react'""", """import { useEffect, useRef, useState } from 'react'""", 1)

s = s.replace("""  /** Brings today back into view, a third in from the left edge. */""",
"""  // Open on the first project rather than on the empty weeks before it.
  const openAt = openingScrollLeft(from, bars, today, px)
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollLeft = openAt
  }, [openAt])
  /** Brings today back into view, a third in from the left edge. */""", 1)

old_bar = """                  <span className="page-db__tl-label">{name(b.id)}</span>"""
new_bar = """                  {(() => {
                    const barWidth = (live.end - live.start + 1) * px
                    return barWidth < 72 ? (
                      <span className="page-db__tl-label page-db__tl-label--out" style={{ left: barWidth + 6 }}>
                        {name(b.id)}
                      </span>
                    ) : (
                      <span className="page-db__tl-label">{name(b.id)}</span>
                    )
                  })()}"""
assert old_bar in s
s = s.replace(old_bar, new_bar, 1)
open(p, 'w').write(s)

# 3. CSS for the label that sits beside a narrow bar.
p = 'src/database/ui/database.css'
s = open(p).read()
anchor = """.page-db__tl-handle {"""
add = """.page-db__tl-label--out {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  flex: none;
  padding: 0;
  max-width: 12rem;
}
"""
assert anchor in s
s = s.replace(anchor, add + anchor, 1)
open(p, 'w').write(s)
print('patched')
