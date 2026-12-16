p = 'src/database/ui/timeline.tsx'
s = open(p).read()

if 'scrolled' not in s:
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

old = """            <div className="page-db__tl-today" style={{ left: (today - from) * px }}>
              <span className="page-db__tl-today-chip">Today</span>
            </div>"""
new = """            <div className="page-db__tl-today" style={{ left: todayLeft }}>
              <span className="page-db__tl-today-chip">Today</span>
            </div>
            {todayLeft < scrolled - 1 ? (
              <span className="page-db__tl-today-edge" style={{ left: scrolled + 4 }}>
                {`\\u2190 Today`}
              </span>
            ) : null}
            {todayLeft > scrolled + (scrollRef.current?.clientWidth ?? 0) ? (
              <span
                className="page-db__tl-today-edge"
                style={{ left: scrolled + (scrollRef.current?.clientWidth ?? 0) - 64 }}
              >
                {`Today \\u2192`}
              </span>
            ) : null}"""
assert old in s, 'today block'
s = s.replace(old, new, 1)

s = s.replace("""  const ticks = axisTicks(from, to, px, zoom)""",
"""  const todayLeft = (today - from) * px
  const ticks = axisTicks(from, to, px, zoom)""", 1)

old_open = """  const openAt = openingScrollLeft(axisRange(bars, today).from, bars, today, px)"""
new_open = """  const openAt = openingScrollLeft(axisRange(bars, today).from, bars, today, px, true)"""
assert old_open in s, 'openAt'
s = s.replace(old_open, new_open, 1)
open(p, 'w').write(s)
print('view ok')
