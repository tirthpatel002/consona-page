/** Rows below this count render in full; windowing only pays off on large tables. */
export const WINDOW_FROM = 300
export const ROW_HEIGHT = 34
const OVERSCAN = 20

export interface RowWindow {
  readonly start: number
  readonly end: number
  /** Pixel height of the spacer above and below the rendered rows. */
  readonly before: number
  readonly after: number
}

/**
 * Which rows to render. `offset` is how far the first row's top sits above the viewport top
 * (positive once scrolled past it); `viewport` is the visible height. Fixed row height keeps this pure.
 */
export function windowRows(
  count: number,
  offset: number,
  viewport: number,
  rowHeight = ROW_HEIGHT,
  overscan = OVERSCAN,
): RowWindow {
  const first = Math.floor(Math.max(0, offset) / rowHeight)
  const visible = Math.ceil(Math.max(0, viewport) / rowHeight) + 1
  const start = Math.min(count, Math.max(0, first - overscan))
  const end = Math.min(count, first + visible + overscan)
  return { start, end, before: start * rowHeight, after: (count - end) * rowHeight }
}
