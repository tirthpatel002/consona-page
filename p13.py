p = 'src/database/ui/timeline.tsx'
s = open(p).read()
old = """                      className="page-db__tl-label page-db__tl-label--out"
                      style={{ left: (live.start - from) * px + barWidth + 6 }}"""
new = """                      className={`page-db__tl-label page-db__tl-label--out${
                        (live.start - from) * px + barWidth + nameWidth > width ? ' is-left' : ''
                      }`}
                      style={
                        (live.start - from) * px + barWidth + nameWidth > width
                          ? { left: Math.max(0, (live.start - from) * px - nameWidth - 6) }
                          : { left: (live.start - from) * px + barWidth + 6 }
                      }"""
assert old in s, 'out label'
s = s.replace(old, new, 1)
open(p, 'w').write(s)

p = 'src/database/ui/database.css'
s = open(p).read()
old = """.page-db__tl-label--out {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  padding: 0;
  max-width: 12rem;
  pointer-events: none;
}"""
new = """.page-db__tl-label--out {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  padding: 0;
  max-width: 12rem;
  pointer-events: none;
}
/* A label that would run off the right of the grid sits to the left of its bar instead. */
.page-db__tl-label--out.is-left {
  text-align: right;
}"""
if old in s:
    s = s.replace(old, new, 1)
    open(p, 'w').write(s)
print('ok')
