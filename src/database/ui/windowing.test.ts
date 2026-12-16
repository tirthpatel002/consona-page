import { describe, expect, it } from 'vitest'
import { ROW_HEIGHT, windowRows } from './windowing'

describe('windowRows', () => {
  it('renders a small slice of 10k rows at the top', () => {
    const w = windowRows(10_000, 0, 800)
    expect(w.start).toBe(0)
    expect(w.end - w.start).toBeLessThan(80)
    expect(w.before).toBe(0)
    expect(w.before + (w.end - w.start) * ROW_HEIGHT + w.after).toBe(10_000 * ROW_HEIGHT)
  })
  it('follows the scroll position and keeps total height', () => {
    const w = windowRows(10_000, ROW_HEIGHT * 5000, 800)
    expect(w.start).toBeGreaterThan(4900)
    expect(w.end).toBeLessThan(5100)
    expect(w.before + (w.end - w.start) * ROW_HEIGHT + w.after).toBe(10_000 * ROW_HEIGHT)
  })
  it('clamps at the end and for negative offsets', () => {
    expect(windowRows(100, 1e9, 800).end).toBe(100)
    expect(windowRows(100, -500, 800).start).toBe(0)
    expect(windowRows(0, 0, 800)).toEqual({ start: 0, end: 0, before: 0, after: 0 })
  })
})
