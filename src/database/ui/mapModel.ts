import type { PlaceValue, StoredRow } from '../types'

/** Most pins a map view draws. */
export const MAX_ITEMS = 500

export interface Pin {
  readonly id: string
  readonly name: string
  readonly address?: string
  readonly title: string
  readonly lat: number
  readonly lng: number
  /** Position in the plot, 0..1 left to right and top to bottom. */
  readonly x: number
  readonly y: number
}

export interface MapData {
  readonly pins: readonly Pin[]
  /** Rows with a place that has no coordinates yet. */
  readonly unplaced: readonly { readonly id: string; readonly name: string; readonly title: string }[]
  /** Rows that were dropped because the cap was reached. */
  readonly overCap: number
}

/**
 * Lays out pins for the map view with a simple equirectangular projection over the bounding box of the
 * coordinates. Rows beyond MAX_ITEMS with coordinates are dropped (`overCap`); places without coordinates are
 * listed separately (`unplaced`).
 */
export function mapData(rows: readonly StoredRow[], property: { readonly id: string } | undefined): MapData {
  if (!property) return { pins: [], unplaced: [], overCap: 0 }
  const placed: { id: string; name: string; address?: string; title: string; lat: number; lng: number }[] = []
  const unplaced: { id: string; name: string; title: string }[] = []
  for (const row of rows) {
    const v = row.values[property.id] as PlaceValue | undefined | null
    if (!v || v.name.trim() === '') continue
    const title = String(row.values['title'] ?? '')
    if (typeof v.lat === 'number' && typeof v.lng === 'number' && Number.isFinite(v.lat) && Number.isFinite(v.lng))
      placed.push({
        id: row.id,
        name: v.name,
        ...(v.address ? { address: v.address } : {}),
        title,
        lat: v.lat,
        lng: v.lng,
      })
    else unplaced.push({ id: row.id, name: v.name, title })
  }
  const used = placed.slice(0, MAX_ITEMS)
  const overCap = placed.length - used.length
  const lats = used.map((p) => p.lat)
  const lngs = used.map((p) => p.lng)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLng = Math.min(...lngs)
  const maxLng = Math.max(...lngs)
  const latSpan = maxLat - minLat
  const lngSpan = maxLng - minLng
  const pins: Pin[] = used.map((p) => ({
    ...p,
    x: lngSpan === 0 ? 0.5 : (p.lng - minLng) / lngSpan,
    y: latSpan === 0 ? 0.5 : (maxLat - p.lat) / latSpan,
  }))
  return { pins, unplaced, overCap }
}

export interface PlacedPin extends Pin {
  readonly px: number
  readonly py: number
  readonly color?: string | null
}

export interface PinCluster {
  readonly id: string
  readonly px: number
  readonly py: number
  readonly lat: number
  readonly lng: number
  readonly pins: readonly PlacedPin[]
}

/**
 * Greedy distance-based pin clustering in screen pixels. Single-pin clusters stay individual pins;
 * overlapping pins within `radiusPx` merge into one cluster centered at their centroid.
 */
export function clusterPins(pins: readonly PlacedPin[], radiusPx = 32): readonly PinCluster[] {
  const clusters: { sumPx: number; sumPy: number; sumLat: number; sumLng: number; pins: PlacedPin[] }[] = []
  const r2 = radiusPx * radiusPx
  for (const pin of pins) {
    let target: (typeof clusters)[number] | undefined
    for (const c of clusters) {
      const cx = c.sumPx / c.pins.length
      const cy = c.sumPy / c.pins.length
      const dx = pin.px - cx
      const dy = pin.py - cy
      if (dx * dx + dy * dy <= r2) {
        target = c
        break
      }
    }
    if (target) {
      target.sumPx += pin.px
      target.sumPy += pin.py
      target.sumLat += pin.lat
      target.sumLng += pin.lng
      target.pins.push(pin)
    } else {
      clusters.push({ sumPx: pin.px, sumPy: pin.py, sumLat: pin.lat, sumLng: pin.lng, pins: [pin] })
    }
  }
  return clusters.map((c) => ({
    id: c.pins.length === 1 ? (c.pins[0]?.id ?? '') : `cluster:${c.pins.map((p) => p.id).join(',')}`,
    px: c.sumPx / c.pins.length,
    py: c.sumPy / c.pins.length,
    lat: c.sumLat / c.pins.length,
    lng: c.sumLng / c.pins.length,
    pins: c.pins,
  }))
}
