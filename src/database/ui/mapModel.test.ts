import { describe, expect, it } from 'vitest'
import { MAX_ITEMS, mapData } from './mapModel'
import type { StoredRow } from '../types'

const row = (id: string, place: unknown, title = id): StoredRow =>
  ({ id, values: { title, p: place } }) as unknown as StoredRow

describe('mapModel', () => {
  it('projects pins into the plot and lists places without coordinates', () => {
    const rows = [
      row('a', { name: 'West', lat: 10, lng: -10 }),
      row('b', { name: 'East', lat: 20, lng: 30 }),
      row('c', { name: 'No coords' }),
    ]
    const d = mapData(rows, { id: 'p' })
    expect(d.pins).toHaveLength(2)
    expect(d.pins[0]).toMatchObject({ id: 'a', x: 0, y: 1 })
    expect(d.pins[1]).toMatchObject({ id: 'b', x: 1, y: 0 })
    expect(d.unplaced).toEqual([{ id: 'c', name: 'No coords', title: 'c' }])
    expect(d.overCap).toBe(0)
  })

  it('centers a single pin and ignores empty places and other properties', () => {
    const d = mapData([row('a', { name: 'Only', lat: 5, lng: 5 }), row('b', null), row('c', { name: ' ' })], {
      id: 'p',
    })
    expect(d.pins).toEqual([expect.objectContaining({ id: 'a', x: 0.5, y: 0.5 })])
    expect(d.unplaced).toEqual([])
  })

  it('caps pins at the maximum and counts the rest', () => {
    const rows = Array.from({ length: MAX_ITEMS + 7 }, (_, i) =>
      row(`r${String(i)}`, { name: `P${String(i)}`, lat: i, lng: i }),
    )
    const d = mapData(rows, { id: 'p' })
    expect(d.pins).toHaveLength(MAX_ITEMS)
    expect(d.overCap).toBe(7)
  })

  it('returns empty data without a chosen property', () => {
    expect(mapData([row('a', { name: 'X', lat: 1, lng: 1 })], undefined)).toEqual({
      pins: [],
      unplaced: [],
      overCap: 0,
    })
  })
})
