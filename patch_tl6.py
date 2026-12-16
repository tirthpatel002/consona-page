p = 'src/database/ui/timeline.tsx'
s = open(p).read()

# 1. The narrow-bar label moves out of the bar, so it is not clipped by the bar's own width.
old = """                    {(() => {
                      const barWidth = (live.end - live.start + 1) * px
                      return barWidth < 72 ? (
                        <span className="page-db__tl-label page-db__tl-label--out" style={{ left: barWidth + 6 }}>
                          {name(b.id)}
                        </span>
                      ) : (
                        <span className="page-db__tl-label">{name(b.id)}</span>
                      )
                    })()}"""
new = """                    {narrow ? null : <span className="page-db__tl-label">{name(b.id)}</span>}"""
assert old in s, 'label block'
s = s.replace(old, new, 1)

old_open = """            {bars.map((b) => {
              const live = drag?.id === b.id ? dragBar(b, drag.edge, drag.delta) : b
              return ("""
new_open = """            {bars.map((b) => {
              const live = drag?.id === b.id ? dragBar(b, drag.edge, drag.delta) : b
              const barWidth = (live.end - live.start + 1) * px
              // A bar too narrow to hold its name shows the name beside it, where it stays readable.
              const narrow = barWidth < 72
              return ("""
assert old_open in s, 'map open'
s = s.replace(old_open, new_open, 1)

old_close = """                    />
                  </div>
                </div>
              )
            })}"""
new_close = """                    />
                  </div>
                  {narrow ? (
                    <span
                      className="page-db__tl-label page-db__tl-label--out"
                      style={{ left: (live.start - from) * px + barWidth + 6 }}
                    >
                      {name(b.id)}
                    </span>
                  ) : null}
                </div>
              )
            })}"""
assert old_close in s, 'map close'
s = s.replace(old_close, new_close, 1)
open(p, 'w').write(s)
print('patched view')
