p = 'src/database/ui/timeline.tsx'
s = open(p).read()

# 1. Label placement plan, computed once so labels never collide or leave the grid.
anchor = """  const ticks = axisTicks(from, to, px, zoom)
  const bands = monthBands(from, to)"""
add = """  const ticks = axisTicks(from, to, px, zoom)
  const bands = monthBands(from, to)
  // Where each name goes: inside its bar, beside it, or nowhere when it would collide or run off the grid.
  // Below 520px the row column already carries the names, so bars go without labels there.
  const narrowView = viewWidth > 0 && viewWidth < 520
  const labelPlan = new Map<string, { where: 'inside' | 'right' | 'left' | 'none'; left: number }>()
  {
    let occupied = -Infinity
    const ordered = [...bars].sort((a, b) => a.start - b.start || a.end - b.end)
    for (const b of ordered) {
      const barLeft = (b.start - from) * px
      const barWidth = b.start === b.end ? Math.max(px, 14) : (b.end - b.start + 1) * px
      const nameWidth = name(b.id).length * 6.6 + 14
      if (barWidth >= nameWidth + 8) {
        labelPlan.set(b.id, { where: 'inside', left: barLeft })
        occupied = Math.max(occupied, barLeft + barWidth)
        continue
      }
      if (narrowView) {
        labelPlan.set(b.id, { where: 'none', left: barLeft })
        continue
      }
      const rightStart = barLeft + barWidth + 6
      if (rightStart > occupied + 8 && rightStart + nameWidth <= width) {
        labelPlan.set(b.id, { where: 'right', left: rightStart })
        occupied = rightStart + nameWidth
        continue
      }
      const leftStart = barLeft - nameWidth - 6
      if (leftStart >= 0 && leftStart > occupied + 8) {
        labelPlan.set(b.id, { where: 'left', left: leftStart })
        occupied = leftStart + nameWidth
        continue
      }
      labelPlan.set(b.id, { where: 'none', left: barLeft })
    }
  }
  // The row column sizes to the longest name it has to hold.
  const longestName = bars.reduce((n, b) => Math.max(n, name(b.id).length), 0)
  const namesWidth = `${String(Math.min(26, Math.max(8, longestName * 0.62 + 1.6)))}rem`"""
assert anchor in s, 'anchor'
s = s.replace(anchor, add, 1)

# 2. Row column takes the computed width.
old = """          <div className="page-db__tl-names">"""
new = """          <div className="page-db__tl-names" style={{ width: namesWidth }}>"""
assert old in s, 'names'
s = s.replace(old, new, 1)

# 3. Bar label follows the plan.
old = """              const single = live.start === live.end
              const barWidth = single ? Math.max(px, 14) : (live.end - live.start + 1) * px
              // A bar that cannot hold its whole name shows the name beside it rather than clipping it.
              const nameWidth = name(b.id).length * 6.6 + 14
              const narrow = barWidth < 72 || barWidth < nameWidth"""
new = """              const single = live.start === live.end
              const barWidth = single ? Math.max(px, 14) : (live.end - live.start + 1) * px
              const plan = labelPlan.get(b.id) ?? { where: 'none' as const, left: 0 }"""
assert old in s, 'narrow block'
s = s.replace(old, new, 1)

old = """                    {single ? (
                      <span className="page-db__tl-dot" aria-hidden="true" />
                    ) : narrow ? null : (
                      <span className="page-db__tl-label">{name(b.id)}</span>
                    )}"""
new = """                    {single ? (
                      <span className="page-db__tl-dot" aria-hidden="true" />
                    ) : plan.where === 'inside' ? (
                      <span className="page-db__tl-label">{name(b.id)}</span>
                    ) : null}"""
assert old in s, 'inside label'
s = s.replace(old, new, 1)

old = """                  {narrow ? (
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
new = """                  {plan.where === 'right' || plan.where === 'left' ? (
                    <span
                      className={`page-db__tl-label page-db__tl-label--out${
                        plan.where === 'left' ? ' is-left' : ''
                      }`}
                      style={{ left: plan.left }}
                    >
                      {name(b.id)}
                    </span>
                  ) : null}"""
assert old in s, 'out label'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('ok')
