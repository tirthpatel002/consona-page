import { createElement, type ComponentType, type ReactNode } from 'react'
import type { MapSlotProps } from './host'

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
 * default; pass `style` (a style URL or spec) to use another. The map fits the pins on first draw.
 *
 *   import { Map, MapMarker, MarkerPin } from '@consona/interface-map'
 *   host.renderMap = interfaceMapSlot({ Map, MapMarker, MarkerPin }, { style })
 */
export function interfaceMapSlot(
  parts: InterfaceMapParts,
  options: { readonly style?: unknown } = {},
): (props: MapSlotProps) => ReactNode {
  return ({ pins, onOpen }) => {
    const lats = pins.map((p) => p.lat)
    const lngs = pins.map((p) => p.lng)
    const center = [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2]
    return createElement(
      parts.Map,
      {
        className: 'page-db__map-canvas',
        'aria-label': 'Map of places',
        viewport: { center, zoom: pins.length === 1 ? 11 : 3 },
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
