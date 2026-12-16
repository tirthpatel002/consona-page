p = 'src/database/ui/timeline.tsx'
s = open(p).read()

s = s.replace("""  monthTicks,
  openingScrollLeft,""", """  openingScrollLeft,""", 1)

s = s.replace("""  const [scrolled, setScrolled] = useState(0)""",
"""  const [scrolled, setScrolled] = useState(0)
  const [viewWidth, setViewWidth] = useState(0)""", 1)

old = """  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollLeft = openAt
  }, [openAt])"""
new = """  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = openAt
    setViewWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      setViewWidth(el.clientWidth)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [openAt])"""
assert old in s, 'effect'
s = s.replace(old, new, 1)

old = """            {todayLeft > scrolled + (scrollRef.current?.clientWidth ?? 0) ? (
              <span
                className="page-db__tl-today-edge"
                style={{ left: scrolled + (scrollRef.current?.clientWidth ?? 0) - 64 }}
              >"""
new = """            {viewWidth > 0 && todayLeft > scrolled + viewWidth ? (
              <span className="page-db__tl-today-edge" style={{ left: scrolled + viewWidth - 64 }}>"""
assert old in s, 'edge right'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('ok')
