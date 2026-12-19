import { describe, expect, it } from 'vitest'
import { TILE, boundsOf, fitZoom, placeLabels, project, tilesFor, worldPoint } from './mapTiles'

describe('map projection', () => {
  it('puts the equator and the meridian at the middle', () => {
    const p = project({ lat: 0, lng: 0 })
    expect(p.x).toBeCloseTo(0.5, 6)
    expect(p.y).toBeCloseTo(0.5, 6)
  })

  it('moves east and south in the unit square', () => {
    const west = project({ lat: 51.5, lng: -0.12 })
    const east = project({ lat: 51.5, lng: 13.4 })
    const south = project({ lat: 41.9, lng: 12.5 })
    expect(east.x).toBeGreaterThan(west.x)
    expect(south.y).toBeGreaterThan(west.y)
  })

  it('doubles the world every zoom level', () => {
    const a = worldPoint({ lat: 51.5, lng: -0.12 }, 3)
    const b = worldPoint({ lat: 51.5, lng: -0.12 }, 4)
    expect(b.x).toBeCloseTo(a.x * 2, 6)
    expect(b.y).toBeCloseTo(a.y * 2, 6)
  })
})

describe('framing a set of places', () => {
  it('keeps the pins inside the frame at the chosen zoom', () => {
    const places = [
      { lat: 51.5, lng: -0.12 },
      { lat: 52.52, lng: 13.4 },
      { lat: 41.9, lng: 12.5 },
    ]
    const bounds = boundsOf(places)
    expect(bounds).not.toBeNull()
    if (!bounds) return
    const zoom = fitZoom(bounds, 720, 360)
    const a = worldPoint(bounds.min, zoom)
    const b = worldPoint(bounds.max, zoom)
    expect(Math.abs(b.x - a.x)).toBeLessThanOrEqual(720)
    expect(Math.abs(b.y - a.y)).toBeLessThanOrEqual(360)
  })

  it('zooms further in for a tighter cluster', () => {
    const wideBounds = boundsOf([
      { lat: 51.5, lng: -0.12 },
      { lat: 52.5, lng: 13.4 },
    ])
    const tightBounds = boundsOf([
      { lat: 51.5, lng: -0.12 },
      { lat: 51.52, lng: -0.1 },
    ])
    if (!wideBounds || !tightBounds) throw new Error('expected bounds')
    const wide = fitZoom(wideBounds, 720, 360)
    const tight = fitZoom(tightBounds, 720, 360)
    expect(tight).toBeGreaterThan(wide)
  })

  it('reports no bounds for no places', () => {
    expect(boundsOf([])).toBeNull()
  })
})

describe('tiles for a frame', () => {
  it('covers the whole frame', () => {
    const zoom = 4
    const origin = { x: 100, y: 60 }
    const tiles = tilesFor(origin, 400, 300, zoom)
    expect(tiles.length).toBeGreaterThan(0)
    const minLeft = Math.min(...tiles.map((t) => t.left))
    const maxRight = Math.max(...tiles.map((t) => t.left + TILE))
    const minTop = Math.min(...tiles.map((t) => t.top))
    const maxBottom = Math.max(...tiles.map((t) => t.top + TILE))
    expect(minLeft).toBeLessThanOrEqual(0)
    expect(maxRight).toBeGreaterThanOrEqual(400)
    expect(minTop).toBeLessThanOrEqual(0)
    expect(maxBottom).toBeGreaterThanOrEqual(300)
  })

  it('wraps x past the date line and never asks for a row off the world', () => {
    const zoom = 2
    const tiles = tilesFor({ x: -200, y: 0 }, 400, 400, zoom)
    expect(tiles.every((t) => t.x >= 0 && t.x < 2 ** zoom)).toBe(true)
    expect(tiles.every((t) => t.y >= 0 && t.y < 2 ** zoom)).toBe(true)
    expect(tiles.some((t) => t.x === 3)).toBe(true)
  })
})

describe('labels beside pins', () => {
  it('keeps two names off each other', () => {
    const labels = placeLabels([
      { x: 100, y: 100, text: 'London' },
      { x: 104, y: 102, text: 'Berlin' },
    ])
    const shown = labels.filter((l) => l.show)
    expect(shown.length).toBe(2)
    const a = labels[0]
    const b = labels[1]
    expect(b.side).not.toBe(a.side)
  })

  it('hides a name rather than letting it overlap', () => {
    const labels = placeLabels(
      [
        { x: 100, y: 100, text: 'London' },
        { x: 100, y: 100, text: 'Berlin' },
        { x: 100, y: 100, text: 'Rome' },
        { x: 100, y: 100, text: 'Lisbon' },
        { x: 100, y: 100, text: 'Madrid' },
      ],
      { charWidth: 12 },
    )
    expect(labels.filter((l) => l.show).length).toBeLessThan(5)
    expect(labels[0].show).toBe(true)
  })

  it('leaves a lone name on the right of its pin', () => {
    const [label] = placeLabels([{ x: 50, y: 50, text: 'Rome' }])
    expect(label.show).toBe(true)
    expect(label.side).toBe('right')
  })
})

describe('labels keep clear of other pins', () => {
  it('moves a name off a neighbouring pin', () => {
    const labels = placeLabels([
      { x: 100, y: 100, text: 'London' },
      { x: 130, y: 100, text: 'Berlin' },
    ])
    // Berlin's name cannot sit on London's pin, and London's cannot sit on Berlin's.
    expect(labels[0].show).toBe(true)
    expect(labels[0].side).toBe('left')
  })
})

describe('labels stay inside the frame', () => {
  it('moves a name at the right edge to the other side', () => {
    const labels = placeLabels([{ x: 350, y: 100, text: 'Singapore hub' }], {
      frame: { width: 358, height: 360 },
    })
    expect(labels[0].show).toBe(true)
    expect(labels[0].side).toBe('left')
  })
})
