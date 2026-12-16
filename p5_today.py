p = 'src/database/ui/timeline.tsx'
s = open(p).read()

# Track the scroll offset so the today marker can pin to the edge when today is out of view.
s = s.replace("""  const [showNames, setShowNames] = useState(true)""",
"""  const [showNames, setShowNames] = useState(true)
  const [scrolled, setScrolled] = useState(0)""", 1)

s = s.replace("""        <div className="page-db__tl-scroll" ref={scrollRef}>""",
"""        <div
          className="page-db__tl-scroll"
          ref={scrollRef}
          onScroll={(e) => {
            setScrolled(e.currentTarget.scrollLeft)
          }}
        >""", 1)

# Today: a chip on the line, plus an edge marker when today sits outside the visible range.
old = """          <div className="page-db__tl-today" style={{ left: (today - from) * px }}>
            <span className="page-db__tl-today-chip">Today</span>
          </div>"""
new = """          <div className="page-db__tl-today" style={{ left: (today - from) * px }}>
            <span className="page-db__tl-today-chip">Today</span>
          </div>
          {todayLeft < scrolled - 1 ? (
            <span className="page-db__tl-today-edge" style={{ left: scrolled + 4 }}>
              {`\\u2190 Today`}
            </span>
          ) : null}
          {todayLeft > scrolled + (scrollRef.current?.clientWidth ?? 0) ? (
            <span className="page-db__tl-today-edge" style={{ left: scrolled + (scrollRef.current?.clientWidth ?? 0) - 64 }}>
              {`Today \\u2192`}
            </span>
          ) : null}"""
assert old in s, 'today block'
s = s.replace(old, new, 1)

# todayLeft next to the other computed values
s = s.replace("""  const ticks = axisTicks(from, to, px, zoom)""",
"""  const todayLeft = (today - from) * px
  const ticks = axisTicks(from, to, px, zoom)""", 1)

# Open on the data, not on today, so the projects are on screen at once.
old_open = """  const openAt = openingScrollLeft(axisRange(bars, today).from, bars, today, px)"""
new_open = """  const openAt = openingScrollLeft(axisRange(bars, today).from, bars, today, px, true)"""
assert old_open in s, 'openAt'
s = s.replace(old_open, new_open, 1)
open(p, 'w').write(s)

# openingScrollLeft: data first, with an option to keep today in view.
p = 'src/database/ui/timelineModel.ts'
s = open(p).read()
old = """export function openingScrollLeft(from: number, bars: readonly Bar[], today: number, pxPerDay: number): number {
  const first = bars.reduce<number | null>((min, b) => (min === null || b.start < min ? b.start : min), null)
  // Today stays in view too, so the today line is on screen when the view opens.
  const day = first === null ? today : Math.min(first, today)
  return Math.max(0, Math.round((day - from) * pxPerDay) - 8)
}"""
new = """export function openingScrollLeft(
  from: number,
  bars: readonly Bar[],
  today: number,
  pxPerDay: number,
  withToday = false,
): number {
  const first = bars.reduce<number | null>((min, b) => (min === null || b.start < min ? b.start : min), null)
  const day = first === null || withToday ? Math.min(first ?? today, today) : first
  return Math.max(0, Math.round((day - from) * pxPerDay) - 8)
}"""
assert old in s, 'model open'
s = s.replace(old, new, 1)
open(p, 'w').write(s)

# CSS: stronger bar tint, edge chip, chip in the tick row.
p = 'src/database/ui/database.css'
s = open(p).read()
old = """.page-db__tl-bar {
  position: absolute;
  top: 0;
  height: 1.5rem;
  display: flex;
  align-items: center;
  background: var(--chip, var(--page-hover-fill));
  border-radius: 3px;
}"""
new = """.page-db__tl-bar {
  position: absolute;
  top: 0;
  height: 1.5rem;
  display: flex;
  align-items: center;
  background: color-mix(in oklch, var(--chip, var(--page-hover-fill)) 78%, var(--page-fg) 22%);
  border-radius: 3px;
}"""
assert old in s, 'bar tint'
s = s.replace(old, new, 1)

old = """.page-db__tl-dot {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0.625rem;
  height: 0.625rem;
  transform: translate(-50%, -50%) rotate(45deg);
  border-radius: 2px;
  background: var(--chip, var(--page-fg));
  pointer-events: none;"""
new = """.page-db__tl-dot {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0.625rem;
  height: 0.625rem;
  transform: translate(-50%, -50%) rotate(45deg);
  border-radius: 2px;
  background: color-mix(in oklch, var(--chip, var(--page-fg)) 70%, var(--page-fg) 30%);
  pointer-events: none;"""
assert old in s, 'dot tint'
s = s.replace(old, new, 1)

old = """.page-db__tl-today-chip {
  position: absolute;
  top: 0.05rem;"""
new = """.page-db__tl-today-chip {
  position: absolute;
  top: 1.3rem;"""
assert old in s, 'chip pos'
s = s.replace(old, new, 1)

old = """.page-db__tl-today-chip {"""
new = """.page-db__tl-today-edge {
  position: absolute;
  top: 1.3rem;
  z-index: 2;
  padding: 0 0.25rem;
  border-radius: 3px;
  background: var(--page-fg);
  color: var(--page-bg);
  font-size: 0.6875rem;
  line-height: 1.25;
  white-space: nowrap;
  pointer-events: none;
}
.page-db__tl-today-chip {"""
assert old in s, 'edge css'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('patched')
