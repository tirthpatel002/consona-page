p = 'src/database/ui/timeline.tsx'
s = open(p).read()

old = """                  {(() => {
                    const barWidth = (live.end - live.start + 1) * px
                    return barWidth < 72 ? (
                      <span className="page-db__tl-label page-db__tl-label--out" style={{ left: barWidth + 6 }}>
                        {name(b.id)}
                      </span>
                    ) : (
                      <span className="page-db__tl-label">{name(b.id)}</span>
                    )
                  })()}"""
new = """                  {narrow ? null : <span className="page-db__tl-label">{name(b.id)}</span>}"""
assert old in s
s = s.replace(old, new, 1)

old_open = """          {bars.map((b) => {
            const live = drag?.id === b.id ? dragBar(b, drag.edge, drag.delta) : b
            return ("""
new_open = """          {bars.map((b) => {
            const live = drag?.id === b.id ? dragBar(b, drag.edge, drag.delta) : b
            const barWidth = (live.end - live.start + 1) * px
            // A bar too narrow to hold its name shows it beside the bar instead, where it stays readable.
            const narrow = barWidth < 72
            return ("""
assert old_open in s
s = s.replace(old_open, new_open, 1)

old_close = """              </div>
            )
          })}
          {locked || !props.onAddRowValues ? null : ("""
new_close = """              </div>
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
          })}
          {locked || !props.onAddRowValues ? null : ("""
assert old_close in s
s = s.replace(old_close, new_close, 1)
open(p, 'w').write(s)

p = 'src/database/ui/database.css'
s = open(p).read()
old = """.page-db__tl-label--out {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  flex: none;
  padding: 0;
  max-width: 12rem;
}"""
new = """.page-db__tl-label--out {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  padding: 0;
  max-width: 12rem;
  pointer-events: none;
}"""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)

p = 'ex/seed.mjs'
s = open(p).read()
s = s.replace("""    await page.evaluate(() => {
      document.querySelector('.page-db__timeline')?.scrollIntoView({ block: 'start' })
    })""", """    await page.evaluate(() => {
      document.querySelector('.page-db')?.scrollIntoView({ block: 'start' })
    })""", 1)
open(p, 'w').write(s)
print('patched')
