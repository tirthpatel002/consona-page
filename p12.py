p = 'src/database/ui/timelineModel.ts'
s = open(p).read()
old = """export interface MonthBand {
  readonly at: number
  /** Days the month covers inside the axis. */
  readonly days: number
  readonly label: string
}"""
new = """export interface MonthBand {
  readonly at: number
  /** Days the month covers inside the axis. */
  readonly days: number
  readonly label: string
  /** Just the month, for a band too narrow to hold the year. */
  readonly short: string
}"""
assert old in s
s = s.replace(old, new, 1)
old = """    out.push({
      at: start - from,
      days: end - start + 1,
      label: date.toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
    })"""
new = """    out.push({
      at: start - from,
      days: end - start + 1,
      label: date.toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
      short: date.toLocaleString('en', { month: 'short', timeZone: 'UTC' }),
    })"""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)

p = 'src/database/ui/timeline.tsx'
s = open(p).read()
old = """                  <span key={b.at} className="page-db__tl-band" style={{ left: b.at * px, width: b.days * px }}>
                    {b.days * px >= 44 ? b.label : null}
                  </span>"""
new = """                  <span key={b.at} className="page-db__tl-band" style={{ left: b.at * px, width: b.days * px }}>
                    {b.days * px >= 96 ? b.label : b.days * px >= 40 ? b.short : null}
                  </span>"""
assert old in s, 'band label'
s = s.replace(old, new, 1)

old = """              {narrow ? (
                <span
                  className="page-db__tl-label page-db__tl-label--out"
                  style={{ left: (live.start - from) * px + barWidth + 6 }}
                >
                  {name(b.id)}
                </span>
              ) : null}"""
new = """              {narrow ? (
                <span
                  className={`page-db__tl-label page-db__tl-label--out${
                    (live.start - from) * px + barWidth + nameWidth > width ? ' is-left' : ''
                  }`}
                  style={
                    (live.start - from) * px + barWidth + nameWidth > width
                      ? { left: Math.max(0, (live.start - from) * px - nameWidth - 6) }
                      : { left: (live.start - from) * px + barWidth + 6 }
                  }
                >
                  {name(b.id)}
                </span>
              ) : null}"""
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
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('ok')
