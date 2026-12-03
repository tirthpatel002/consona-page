import type { PlaceValue, StoredRow } from '../types'

/** Most pins a map view draws. */
export const MAX_ITEMS = 100

export interface Pin {
  readonly id: string
  readonly name: string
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
 * coordinates. Rows beyond 100 with coordinates are dropped (`overCap`); places without coordinates are
 * listed separately (`unplaced`). No tiles or external services are used.
 */
export function mapData(rows: readonly StoredRow[], property: { readonly id: string } | undefined): MapData {
  if (!property) return { pins: [], unplaced: [], overCap: 0 }
  const placed: { id: string; name: string; title: string; lat: number; lng: number }[] = []
  const unplaced: { id: string; name: string; title: string }[] = []
  for (const row of rows) {
    const v = row.values[property.id] as PlaceValue | undefined | null
    if (!v || v.name.trim() === '') continue
    const title = String(row.values['title'] ?? '')
    if (typeof v.lat === 'number' && typeof v.lng === 'number' && Number.isFinite(v.lat) && Number.isFinite(v.lng))
      placed.push({ id: row.id, name: v.name, title, lat: v.lat, lng: v.lng })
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
