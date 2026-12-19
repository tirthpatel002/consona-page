import { createElement, type ComponentType, type ReactNode } from 'react'
import type { MapSlotProps } from './host'
import { boundsOf, fitZoom } from './mapTiles'

/**
 * The pieces of @consona/interface-map the slot uses. The host imports them (the package and its
 * maplibre-gl peer stay outside this library) and passes them in, so the page core has no map dependency.
 */
export interface InterfaceMapParts {
  readonly Map: ComponentType<Record<string, unknown>>
  readonly MapMarker: ComponentType<Record<string, unknown>>
  readonly MarkerPin?: ComponentType<Record<string, unknown>>
}

/**
 * Builds a `renderMap` for DatabaseHost from interface-map components. Tiles are CARTO's free basemap by
 * default; pass `style` (a style URL or spec) to use another. The map auto-fits the bounds of all pins.
 */
export function interfaceMapSlot(
  parts: InterfaceMapParts,
  options: { readonly style?: unknown } = {},
): (props: MapSlotProps) => ReactNode {
  return ({ pins, onOpen }) => {
    const bounds = boundsOf(pins.map((p) => ({ lat: p.lat, lng: p.lng })))
    const center = bounds ? [(bounds.min.lng + bounds.max.lng) / 2, (bounds.min.lat + bounds.max.lat) / 2] : [0, 0]
    const zoom = pins.length <= 1 ? 11 : bounds ? fitZoom(bounds, 720, 400) : 3
    const fitBounds = bounds
      ? [
          [bounds.min.lng, bounds.min.lat],
          [bounds.max.lng, bounds.max.lat],
        ]
      : undefined
    return createElement(
      parts.Map,
      {
        className: 'page-db__map-canvas',
        'aria-label': 'Map of places',
        viewport: { center, zoom },
        ...(fitBounds ? { bounds: fitBounds } : {}),
        ...(options.style !== undefined ? { mapStyle: options.style } : {}),
      },
      pins.map((pin) =>
        createElement(
          parts.MapMarker,
          {
            key: pin.id,
            longitude: pin.lng,
            latitude: pin.lat,
            tooltip: pin.name,
            onClick: () => onOpen(pin.id),
          },
          parts.MarkerPin ? createElement(parts.MarkerPin, { 'aria-label': pin.name }) : null,
        ),
      ),
    )
  }
}
