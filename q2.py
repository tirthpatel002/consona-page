p = 'src/database/ui/timelineModel.ts'
s = open(p).read()
anchor = "/** The colour a row's bar takes from the view's colour-by select or status property. */"
add = '''export type LabelPlace = 'inside' | 'right' | 'left' | 'none'

export interface LabelPlacement {
  readonly where: LabelPlace
  /** Offset in pixels from the start of the axis. */
  readonly left: number
}

/** Roughly how wide a label is at the timeline's font size, used to decide where it can go. */
export function labelWidth(text: string): number {
  return text.length * 6.6 + 14
}

/**
 * Decides where each bar's name goes. A name that fits inside its bar stays there. Otherwise it goes to the
 * right of the bar, or to the left when the right side is taken or would run off the grid; a name that cannot be
 * placed without overlapping the previous one is dropped. On a phone the row column already names every row, so
 * no name is drawn beside a bar at all.
 */
export function planLabels(
  bars: readonly Bar[],
  nameOf: (id: string) => string,
  from: number,
  pxPerDay: number,
  gridWidth: number,
  phone: boolean,
): Map<string, LabelPlacement> {
  const out = new Map<string, LabelPlacement>()
  let occupied = -Infinity
  const ordered = [...bars].sort((a, b) => a.start - b.start || a.end - b.end)
  for (const b of ordered) {
    const barLeft = (b.start - from) * pxPerDay
    const barWidth = b.start === b.end ? Math.max(pxPerDay, 14) : (b.end - b.start + 1) * pxPerDay
    const width = labelWidth(nameOf(b.id))
    if (barWidth >= width + 8) {
      out.set(b.id, { where: 'inside', left: barLeft })
      occupied = Math.max(occupied, barLeft + barWidth)
      continue
    }
    if (phone) {
      out.set(b.id, { where: 'none', left: barLeft })
      continue
    }
    const rightStart = barLeft + barWidth + 6
    if (rightStart > occupied + 8 && rightStart + width <= gridWidth) {
      out.set(b.id, { where: 'right', left: rightStart })
      occupied = rightStart + width
      continue
    }
    const leftStart = barLeft - width - 6
    if (leftStart >= 0 && leftStart > occupied + 8) {
      out.set(b.id, { where: 'left', left: leftStart })
      occupied = leftStart + width
      continue
    }
    out.set(b.id, { where: 'none', left: barLeft })
  }
  return out
}

'''
assert anchor in s
s = s.replace(anchor, add + anchor, 1)
open(p, 'w').write(s)
print('model ok')

p = 'src/database/ui/timeline.tsx'
s = open(p).read()
start = s.index('  // Where each name goes: inside its bar, beside it, or nowhere when it would collide or run off the grid.')
end = s.index('  // The row column sizes to the longest name it has to hold.')
new = """  // Where each name goes: inside its bar, beside it, or nowhere when it would collide or run off the grid.
  const labelPlan = planLabels(bars, name, from, px, width, phone)
"""
s = s[:start] + new + s[end:]
s = s.replace("""  barColour,
  fitPx,""", """  barColour,
  fitPx,
  planLabels,""", 1)
s = s.replace("""  const narrowView = phone
""", "", 1)
open(p, 'w').write(s)
print('view ok')

p = 'src/database/ui/database.css'
s = open(p).read()
s = s.replace("""  max-width: 12rem;
  pointer-events: none;
}""", """  max-width: 18rem;
  pointer-events: none;
}""", 1)
open(p, 'w').write(s)
print('css ok')
