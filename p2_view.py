p = 'src/database/ui/timeline.tsx'
s = open(p).read()

# a) imports
s = s.replace("""import {
  PX_PER_DAY,
  ZOOMS,
  axisRange,""", """import {
  PX_PER_DAY,
  ZOOMS,
  axisRange,
  axisTicks,
  barColour,
  monthBands,""", 1)

# b) computed values: colour-by property, ticks, bands
old = """  const undated = rows.filter((r) => !byId.has(r.id))"""
new = """  const undated = rows.filter((r) => !byId.has(r.id))
  const colourProps = schema.properties.filter((p) => p.type === 'select' || p.type === 'status')
  const colourBy = typeof view.options['colourBy'] === 'string' ? view.options['colourBy'] : ''
  const colourOf = (id: string): string | null => {
    if (!colourBy) return null
    const row = rows.find((r) => r.id === id)
    return row ? barColour(schema, colourBy, row.values) : null
  }
  const ticks = axisTicks(from, to, px, zoom)
  const bands = monthBands(from, to)"""
assert old in s, 'undated anchor'
s = s.replace(old, new, 1)

# c) head: colour-by picker before the spacer
old_head = """        <span className="page-db__tl-spacer" />"""
new_head = """        {colourProps.length ? (
          <Select
            aria-label="Colour bars by"
            value={colourBy}
            disabled={locked}
            onChange={(e) => props.onViewOptions?.({ ...view.options, colourBy: e.currentTarget.value })}
          >
            <option value="">No colour</option>
            {colourProps.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        ) : null}
        <span className="page-db__tl-spacer" />"""
assert old_head in s, 'spacer'
s = s.replace(old_head, new_head, 1)

# d) axis: month bands over numbered ticks
old_axis_start = """            <div className="page-db__tl-axis">
              {monthTicks(from, to, px).map((t) => (
                <span key={t.at} className="page-db__tl-tick" style={{ left: t.at * px }}>
                  {t.label}
                </span>
              ))}
            </div>"""
new_axis = """            <div className="page-db__tl-axis">
              <div className="page-db__tl-bands">
                {bands.map((b) => (
                  <span key={b.at} className="page-db__tl-band" style={{ left: b.at * px, width: b.days * px }}>
                    {b.days * px >= 44 ? b.label : null}
                  </span>
                ))}
              </div>
              <div className="page-db__tl-ticks">
                {ticks.map((t) => (
                  <span
                    key={t.at}
                    className={`page-db__tl-tick${t.major ? ' is-major' : ''}`}
                    style={{ left: t.at * px }}
                  >
                    {t.label}
                  </span>
                ))}
              </div>
            </div>
            {ticks.map((t) => (
              <span
                key={`grid-${String(t.at)}`}
                className={`page-db__tl-gridline${t.major ? ' is-major' : ''}`}
                style={{ left: t.at * px }}
                aria-hidden="true"
              />
            ))}"""
if old_axis_start in s:
    s = s.replace(old_axis_start, new_axis, 1)
else:
    raise SystemExit('axis block not found')

# e) today line gets a chip
old_today = """          <div className="page-db__tl-today" style={{ left: (today - from) * px }} aria-hidden="true" />"""
new_today = """          <div className="page-db__tl-today" style={{ left: (today - from) * px }}>
            <span className="page-db__tl-today-chip">Today</span>
          </div>"""
assert old_today in s, 'today'
s = s.replace(old_today, new_today, 1)

# f) bars: a single date is a marker, and a bar takes its colour from the chosen property
old_bar = """                  <div
                    className="page-db__tl-bar"
                    role="button"
                    tabIndex={0}
                    style={{ left: (live.start - from) * px, width: (live.end - live.start + 1) * px }}
                    title={`${isoOfDay(live.start)}${live.end > live.start ? ` to ${isoOfDay(live.end)}` : ''}`}"""
new_bar = """                  <div
                    className={`page-db__tl-bar${single ? ' is-point' : ''}${
                      colourOf(b.id) ? ` page-db__chip--${String(colourOf(b.id))}` : ''
                    }`}
                    role="button"
                    tabIndex={0}
                    style={{
                      left: (live.start - from) * px,
                      width: single ? Math.max(px, 14) : (live.end - live.start + 1) * px,
                    }}
                    title={`${isoOfDay(live.start)}${live.end > live.start ? ` to ${isoOfDay(live.end)}` : ''}`}"""
assert old_bar in s, 'bar open'
s = s.replace(old_bar, new_bar, 1)

old_inner = """                    {narrow ? null : <span className="page-db__tl-label">{name(b.id)}</span>}"""
new_inner = """                    {single ? (
                      <span className="page-db__tl-dot" aria-hidden="true" />
                    ) : narrow ? null : (
                      <span className="page-db__tl-label">{name(b.id)}</span>
                    )}"""
assert old_inner in s, 'bar inner'
s = s.replace(old_inner, new_inner, 1)

old_narrow = """              const barWidth = (live.end - live.start + 1) * px
              // A bar too narrow to hold its name shows the name beside it, where it stays readable.
              const narrow = barWidth < 72"""
new_narrow = """              const single = live.start === live.end
              const barWidth = single ? Math.max(px, 14) : (live.end - live.start + 1) * px
              // A bar too narrow to hold its name shows the name beside it, where it stays readable.
              const narrow = barWidth < 72"""
assert old_narrow in s, 'narrow'
s = s.replace(old_narrow, new_narrow, 1)

old_out = """              {narrow && !showNames ? ("""
new_out = """              {narrow && !showNames ? ("""
assert old_out in s
open(p, 'w').write(s)
print('view patched')
