/**
 * The arithmetic a slippy map needs: Web Mercator projection, the tiles that cover a box,
 * and the zoom that fits a set of pins into a frame. No network here, only numbers.
 */

export interface LatLng {
  readonly lat: number
  readonly lng: number
}

export interface Point {
  readonly x: number
  readonly y: number
}

export const TILE = 256
export const MIN_ZOOM = 1
export const MAX_ZOOM = 17

/** Web Mercator: the whole world is a unit square, x to the east and y to the south. */
export function project({ lat, lng }: LatLng): Point {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat))
  const sin = Math.sin((clamped * Math.PI) / 180)
  return {
    x: (lng + 180) / 360,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  }
}

/** World pixel position at a zoom level. */
export function worldPoint(at: LatLng, zoom: number): Point {
  const p = project(at)
  const scale = TILE * 2 ** zoom
  return { x: p.x * scale, y: p.y * scale }
}

/** The box that holds every point, with a little air around it. */
export function boundsOf(points: readonly LatLng[], pad = 0.15): { min: LatLng; max: LatLng } | null {
  if (points.length === 0) return null
  const lat = points.map((p) => p.lat)
  const lng = points.map((p) => p.lng)
  const minLat = Math.min(...lat)
  const maxLat = Math.max(...lat)
  const minLng = Math.min(...lng)
  const maxLng = Math.max(...lng)
  const latPad = Math.max((maxLat - minLat) * pad, 0.02)
  const lngPad = Math.max((maxLng - minLng) * pad, 0.02)
  return {
    min: { lat: Math.max(-85, minLat - latPad), lng: Math.max(-180, minLng - lngPad) },
    max: { lat: Math.min(85, maxLat + latPad), lng: Math.min(180, maxLng + lngPad) },
  }
}

/** The highest zoom at which the whole box still fits in the frame. */
export function fitZoom(
  bounds: { min: LatLng; max: LatLng },
  width: number,
  height: number,
): number {
  for (let zoom = MAX_ZOOM; zoom > MIN_ZOOM; zoom -= 1) {
    const a = worldPoint(bounds.min, zoom)
    const b = worldPoint(bounds.max, zoom)
    if (Math.abs(b.x - a.x) <= width && Math.abs(b.y - a.y) <= height) return zoom
  }
  return MIN_ZOOM
}

export interface TileRef {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly left: number
  readonly top: number
}

/**
 * The tiles that cover a frame whose top-left corner is `origin` (world pixels at `zoom`).
 * Tiles wrap in x, so a frame that crosses the date line still fills.
 */
export function tilesFor(
  origin: Point,
  width: number,
  height: number,
  zoom: number,
): readonly TileRef[] {
  const count = 2 ** zoom
  const firstX = Math.floor(origin.x / TILE)
  const firstY = Math.floor(origin.y / TILE)
  const lastX = Math.floor((origin.x + width) / TILE)
  const lastY = Math.floor((origin.y + height) / TILE)
  const out: TileRef[] = []
  for (let ty = firstY; ty <= lastY; ty += 1) {
    if (ty < 0 || ty >= count) continue
    for (let tx = firstX; tx <= lastX; tx += 1) {
      const wrapped = ((tx % count) + count) % count
      out.push({ x: wrapped, y: ty, z: zoom, left: tx * TILE - origin.x, top: ty * TILE - origin.y })
    }
  }
  return out
}

export interface PinLabel {
  readonly index: number
  readonly x: number
  readonly y: number
  /** Which side of the pin the name sits on. */
  readonly side: 'right' | 'left' | 'above' | 'below'
  readonly show: boolean
}

/**
 * Names beside pins, without two names landing on each other: a name that would collide
 * with one already placed tries the other side of its pin, then gives up and is hidden, so
 * the pin is always visible and the frame never fills with overlapping text.
 */
export function placeLabels(
  pins: readonly { readonly x: number; readonly y: number; readonly text: string }[],
  options: {
    readonly charWidth?: number
    readonly height?: number
    readonly gap?: number
    /** The frame the names must stay inside, so a name is never clipped at an edge. */
    readonly frame?: { readonly width: number; readonly height: number }
  } = {},
): readonly PinLabel[] {
  const charWidth = options.charWidth ?? 6.4
  const height = options.height ?? 18
  const gap = options.gap ?? 11
  const frame = options.frame
  const sides: readonly PinLabel['side'][] = ['right', 'left', 'above', 'below']
  const placed: { x1: number; y1: number; x2: number; y2: number }[] = []
  // A name never covers another pin either, so a crowded frame stays readable.
  const pinBoxes = pins.map((pin) => ({
    x1: pin.x - 9,
    y1: pin.y - 9,
    x2: pin.x + 9,
    y2: pin.y + 9,
  }))
  const hits = (a: { x1: number; y1: number; x2: number; y2: number }, b: typeof a) =>
    a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1
  const out: PinLabel[] = []
  const seen: { text: string; x: number; y: number }[] = []
  for (const [index, pin] of pins.entries()) {
    // Rows that share a place share its coordinates: name it once.
    if (seen.some((s) => s.text === pin.text && Math.abs(s.x - pin.x) < 6 && Math.abs(s.y - pin.y) < 6)) {
      out.push({ index, x: pin.x, y: pin.y, side: 'right', show: false })
      continue
    }
    const w = Math.max(24, pin.text.length * charWidth)
    let chosen: PinLabel | null = null
    for (const side of sides) {
      const box =
        side === 'right'
          ? { x1: pin.x + gap, y1: pin.y - height / 2, x2: pin.x + gap + w, y2: pin.y + height / 2 }
          : side === 'left'
            ? { x1: pin.x - gap - w, y1: pin.y - height / 2, x2: pin.x - gap, y2: pin.y + height / 2 }
            : side === 'above'
              ? { x1: pin.x - w / 2, y1: pin.y - gap - height, x2: pin.x + w / 2, y2: pin.y - gap }
              : { x1: pin.x - w / 2, y1: pin.y + gap, x2: pin.x + w / 2, y2: pin.y + gap + height }
      const outside = frame
        ? box.x1 < 2 || box.y1 < 2 || box.x2 > frame.width - 2 || box.y2 > frame.height - 2
        : false
      if (outside) continue
      const collides =
        placed.some((p) => hits(box, p)) ||
        pinBoxes.some((b, other) => other !== index && hits(box, b))
      if (collides) continue
      placed.push(box)
      seen.push({ text: pin.text, x: pin.x, y: pin.y })
      chosen = { index, x: pin.x, y: pin.y, side, show: true }
      break
    }
    out.push(chosen ?? { index, x: pin.x, y: pin.y, side: 'right', show: false })
  }
  return out
}
