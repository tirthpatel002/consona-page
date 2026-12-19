/**
 * Pure dependency-edge geometry: cubic paths, arrowheads, and stroke segmentation against live bar rects.
 * Zero React. Crossing segments carry the crossed bar's contrast ink for readable strokes.
 */

/** Axis-aligned bar rectangle in timeline content coordinates. */
export interface GanttBarRect {
  readonly id: string
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly fill?: string
  readonly ink?: string
}

/** One stroke piece after splitting a dependency curve against bars. */
export interface GanttDependencyStrokeSegment {
  readonly d: string
  readonly crossing: boolean
  readonly crossingBarId?: string
  readonly crossingInk?: string
}

export interface SegmentDependencyStrokeOptions {
  /** Samples along the cubic (inclusive endpoints). Default: 32. */
  readonly samples?: number
  /** Inflate each bar by this many px (accounts for stroke width). Default: 2. */
  readonly pad?: number
  /** Bar ids to ignore — typically the edge's from/to endpoints. */
  readonly ignoreIds?: ReadonlySet<string> | readonly string[]
}

/** Default visual bar height in pixels. */
export const GANTT_BAR_VISUAL_HEIGHT = 28

/** Build a vertically centered bar rect for a row from live layout. */
export function barRectFromLayout(
  id: string,
  layout: { readonly left: number; readonly width: number },
  rowIndex: number,
  rowHeight: number,
  barHeight = GANTT_BAR_VISUAL_HEIGHT,
  color?: { readonly fill?: string; readonly ink?: string },
): GanttBarRect {
  const height = Math.min(barHeight, rowHeight)
  const top = rowIndex * rowHeight + (rowHeight - height) / 2
  return {
    id,
    left: layout.left,
    top,
    width: Math.max(0, layout.width),
    height,
    ...(color?.fill !== undefined ? { fill: color.fill } : {}),
    ...(color?.ink !== undefined ? { ink: color.ink } : {}),
  }
}

/** Control points with a smooth bend at both ends before settling into the exit/approach direction. */
export function dependencyCubicControls(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { readonly c1x: number; readonly c1y: number; readonly c2x: number; readonly c2y: number } {
  const dx = x2 - x1
  const dy = y2 - y1
  const distance = Math.hypot(dx, dy)
  const angle = Math.atan2(dy, dx)

  const isBackward = dx < 0
  const isVertical = Math.abs(dx) < Math.abs(dy) * 0.5
  const isShort = distance < 200
  const isLong = distance > 800

  let controlDist = distance * 0.4
  if (isShort) controlDist = Math.max(80, distance * 0.5)
  if (isLong) controlDist = Math.min(distance * 0.3, 300)

  if (isBackward) {
    const verticalOffset = Math.max(100, Math.abs(dy) * 0.6)
    const horizontalExtension = Math.max(150, Math.abs(dx) * 0.3)
    return {
      c1x: x1 + horizontalExtension,
      c1y: y1 + (dy > 0 ? verticalOffset : -verticalOffset) * 0.45,
      c2x: x2 - horizontalExtension,
      c2y: y2 + (dy > 0 ? -verticalOffset : verticalOffset) * 0.55,
    }
  }

  if (isVertical) {
    const sideOffset = Math.max(50, Math.abs(dx) * 0.8)
    const sign = dx >= 0 ? 1 : -1
    return {
      c1x: x1 * 1.05 + sign * sideOffset,
      c1y: y1 + dy * 0.3,
      c2x: x2 * 0.95 - sign * sideOffset,
      c2y: y2 * 0.9 - dy * 0.3,
    }
  }

  const angleAdjustment = 0.5 - (Math.abs(angle) / (Math.PI / 2)) * 0.3
  const xFactor = angleAdjustment
  const yFactor = 0.1 + (1 - angleAdjustment) * 0.2
  return {
    c1x: x1 + Math.cos(angle) * controlDist * xFactor,
    c1y: y1 + Math.sin(angle) * controlDist * yFactor + (dy > 0 ? 20 : -20),
    c2x: x2 - Math.cos(angle) * controlDist * xFactor * 1.5,
    c2y: y2 - Math.sin(angle) * controlDist * 0.05,
  }
}

/** SVG cubic path using bent end control points. */
export function dependencyCubicPath(x1: number, y1: number, x2: number, y2: number): string {
  const { c1x, c1y, c2x, c2y } = dependencyCubicControls(x1, y1, x2, y2)
  return `M ${String(x1)} ${String(y1)} C ${String(c1x)} ${String(c1y)}, ${String(c2x)} ${String(c2y)}, ${String(x2)} ${String(y2)}`
}

/** Evaluate a cubic bezier at t in [0, 1]. */
export function cubicBezierPoint(
  t: number,
  x1: number,
  y1: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x2: number,
  y2: number,
): { readonly x: number; readonly y: number } {
  const u = 1 - t
  const uu = u * u
  const tt = t * t
  const uuu = uu * u
  const ttt = tt * t
  return {
    x: uuu * x1 + 3 * uu * t * c1x + 3 * u * tt * c2x + ttt * x2,
    y: uuu * y1 + 3 * uu * t * c1y + 3 * u * tt * c2y + ttt * y2,
  }
}

function pointInBar(x: number, y: number, bar: GanttBarRect, pad: number): boolean {
  return x >= bar.left - pad && x <= bar.left + bar.width + pad && y >= bar.top - pad && y <= bar.top + bar.height + pad
}

function toIgnoreSet(ignoreIds: SegmentDependencyStrokeOptions['ignoreIds']): ReadonlySet<string> | null {
  if (!ignoreIds) return null
  return ignoreIds instanceof Set ? ignoreIds : new Set(ignoreIds)
}

/** First bar (x, y) lies inside, excluding `ignore`. */
export function findCrossedBar(
  x: number,
  y: number,
  bars: readonly GanttBarRect[],
  pad = 2,
  ignore: ReadonlySet<string> | null = null,
): GanttBarRect | null {
  for (const bar of bars) {
    if (ignore?.has(bar.id)) continue
    if (pointInBar(x, y, bar, pad)) return bar
  }
  return null
}

/** True when (x, y) lies inside any bar except those in `ignore`. */
export function pointCrossesBars(
  x: number,
  y: number,
  bars: readonly GanttBarRect[],
  pad = 2,
  ignore: ReadonlySet<string> | null = null,
): boolean {
  return findCrossedBar(x, y, bars, pad, ignore) !== null
}

function polylinePath(points: readonly { readonly x: number; readonly y: number }[]): string {
  const first = points[0]
  if (!first) return ''
  let d = `M ${String(first.x)} ${String(first.y)}`
  for (let i = 1; i < points.length; i++) {
    const pt = points[i]
    if (pt) d += ` L ${String(pt.x)} ${String(pt.y)}`
  }
  return d
}

interface SamplePoint {
  readonly x: number
  readonly y: number
  readonly barId: string | null
  readonly ink?: string
}

function pushSegment(
  segments: GanttDependencyStrokeSegment[],
  run: readonly { readonly x: number; readonly y: number }[],
  barId: string | null,
  ink: string | undefined,
): void {
  const d = polylinePath(run)
  if (!d) return
  if (barId === null) {
    segments.push({ d, crossing: false })
    return
  }
  segments.push({
    d,
    crossing: true,
    crossingBarId: barId,
    ...(ink !== undefined ? { crossingInk: ink } : {}),
  })
}

/**
 * Split a dependency cubic into outside vs bar-crossing stroke segments.
 * When nothing crosses, returns a single smooth cubic segment.
 */
export function segmentDependencyStroke(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bars: readonly GanttBarRect[],
  options: SegmentDependencyStrokeOptions = {},
): GanttDependencyStrokeSegment[] {
  const samples = Math.max(4, options.samples ?? 32)
  const pad = options.pad ?? 2
  const ignore = toIgnoreSet(options.ignoreIds)
  const { c1x, c1y, c2x, c2y } = dependencyCubicControls(x1, y1, x2, y2)

  const points: SamplePoint[] = []
  let anyCrossing = false

  for (let i = 0; i <= samples; i++) {
    const t = i / samples
    const p = cubicBezierPoint(t, x1, y1, c1x, c1y, c2x, c2y, x2, y2)
    const crossed = findCrossedBar(p.x, p.y, bars, pad, ignore)
    if (crossed) anyCrossing = true
    points.push({
      x: p.x,
      y: p.y,
      barId: crossed?.id ?? null,
      ink: crossed?.ink,
    })
  }

  if (!anyCrossing) {
    return [{ d: dependencyCubicPath(x1, y1, x2, y2), crossing: false }]
  }

  const first = points[0]
  if (!first) return []
  const segments: GanttDependencyStrokeSegment[] = []
  let run: { readonly x: number; readonly y: number }[] = [first]
  let runBarId = first.barId
  let runInk = first.ink

  for (let i = 1; i < points.length; i++) {
    const p = points[i]
    if (!p) continue
    if (p.barId === runBarId) {
      run.push(p)
      if (runInk === undefined && p.ink !== undefined) runInk = p.ink
      continue
    }
    run.push(p)
    pushSegment(segments, run, runBarId, runInk)
    run = [p]
    runBarId = p.barId
    runInk = p.ink
  }

  pushSegment(segments, run, runBarId, runInk)
  return segments
}

/** Cull bars that cannot intersect the horizontal span of an edge. */
export function barsNearEdgeSpan(bars: readonly GanttBarRect[], x1: number, x2: number, margin = 8): GanttBarRect[] {
  const lo = Math.min(x1, x2) - margin
  const hi = Math.max(x1, x2) + margin
  const out: GanttBarRect[] = []
  for (const b of bars) {
    if (b.left + b.width < lo || b.left > hi) continue
    out.push(b)
  }
  return out
}

/** Two-sided open arrowhead (chevron) at the cubic end. */
export function outlinedDependencyArrowPath(x1: number, y1: number, x2: number, y2: number, size = 9): string {
  const { c2x, c2y } = dependencyCubicControls(x1, y1, x2, y2)
  let dx = x2 - c2x
  let dy = y2 - c2y
  const len = Math.hypot(dx, dy) || 1
  dx /= len
  dy /= len
  const px = -dy
  const py = dx
  const p1x = x2 - size * dx + size * 0.5 * px
  const p1y = y2 - size * dy + size * 0.5 * py
  const p2x = x2 - size * dx - size * 0.5 * px
  const p2y = y2 - size * dy - size * 0.5 * py
  return `M ${String(x2)} ${String(y2)} L ${String(p1x)} ${String(p1y)} M ${String(x2)} ${String(y2)} L ${String(p2x)} ${String(p2y)}`
}

/** Stroke color for the arrow tip: bar label ink when the tip sits on a bar, else `fallback`. */
export function dependencyTipStroke(
  x: number,
  y: number,
  bars: readonly GanttBarRect[],
  fallback: string,
  pad = 2,
): string {
  const hit = findCrossedBar(x, y, bars, pad)
  return hit?.ink ?? fallback
}
