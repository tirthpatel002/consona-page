import { useEffect, useRef, useState } from 'react'
import { isHttpUrl } from '../properties'
import { MAX_ITEMS, mapData } from './mapModel'
import { boundsOf, fitZoom, placeLabels, tilesFor, worldPoint } from './mapTiles'
import { useDatabaseHost } from './host'
import type { ViewBodyProps } from './views'
import { Select } from './select'

/** The tile layer a host can override; the default needs no key. */
const DEFAULT_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

/** Map view: real tiles from a key-free tile layer, with a pin per place on top. */
export function MapView(props: ViewBodyProps) {
  const { view, schema, rows, locked } = props
  const places = schema.properties.filter((p) => p.type === 'place')
  const property = places.find((p) => p.id === view.options['mapProperty']) ?? places[0]
  const base = mapData(rows, property)
  const host = useDatabaseHost()
  const tiles =
    host?.renderMap && property && base.pins.length > 0
      ? host.renderMap({ pins: base.pins, onOpen: props.onOpen })
      : null

  // The frame measures itself, so the same pins fit a phone and a desktop.
  const frame = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ w: 720, h: 400 })
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const measure = () => setSize({ w: Math.max(160, el.clientWidth), h: Math.max(160, el.clientHeight) })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [tiles])

  const rawTemplate = typeof view.options['tileUrl'] === 'string' ? view.options['tileUrl'].trim() : ''
  const template = rawTemplate && isHttpUrl(rawTemplate.replace(/\{[zxy]\}/g, '0')) ? rawTemplate : DEFAULT_TILES
  const tileUrl = (z: number, x: number, y: number) => {
    const built = template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
    return isHttpUrl(built)
      ? built
      : DEFAULT_TILES.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
  }
  const bounds = boundsOf(base.pins.map((p) => ({ lat: p.lat, lng: p.lng })))
  const zoom = bounds ? fitZoom(bounds, size.w, size.h) : 2
  const centre = bounds
    ? worldPoint({ lat: (bounds.min.lat + bounds.max.lat) / 2, lng: (bounds.min.lng + bounds.max.lng) / 2 }, zoom)
    : { x: 0, y: 0 }
  const origin = { x: centre.x - size.w / 2, y: centre.y - size.h / 2 }
  const placedPins = base.pins.map((pin) => {
    const at = worldPoint({ lat: pin.lat, lng: pin.lng }, zoom)
    return { ...pin, px: at.x - origin.x, py: at.y - origin.y }
  })
  const labels = placeLabels(
    placedPins.map((p) => ({ x: p.px, y: p.py, text: p.name })),
    { frame: { width: size.w, height: size.h } },
  )
  const data = {
    ...base,
    pins: placedPins,
    labels,
    tiles: bounds ? tilesFor(origin, size.w, size.h, zoom) : [],
  }
  return (
    <div className="page-db__map">
      <div className="page-db__cal-head">
        {places.length === 0 ? (
          <span className="page-db__muted">Add a place property to put rows on the map.</span>
        ) : (
          <Select
            aria-label="Map place property"
            value={property?.id ?? ''}
            disabled={locked}
            onChange={(e) => props.onViewOptions?.({ ...view.options, mapProperty: e.currentTarget.value })}
          >
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
        {data.overCap > 0 ? (
          <span className="page-db__muted">
            Showing the first {MAX_ITEMS} places with coordinates ({data.overCap} more not shown).
          </span>
        ) : null}
      </div>
      {tiles ? (
        <div className="page-db__map-tiles">{tiles}</div>
      ) : property && data.pins.length > 0 ? (
        <div className="page-db__tilemap" ref={frame} role="img" aria-label="Map of places">
          {data.tiles.map((tile) => (
            <img
              key={`${String(tile.z)}/${String(tile.x)}/${String(tile.y)}`}
              className="page-db__tile"
              src={tileUrl(tile.z, tile.x, tile.y)}
              alt=""
              decoding="async"
              draggable={false}
              style={{ left: tile.left, top: tile.top }}
            />
          ))}
          {data.pins.map((pin, i) => {
            const label = data.labels[i]
            return (
              <button
                key={pin.id}
                type="button"
                className="page-db__pin"
                style={{ left: pin.px, top: pin.py }}
                onClick={() => props.onOpen(pin.id)}
                title={`${pin.name}: ${pin.title}`}
              >
                <span className="page-db__pin-dot" />
                {label?.show ? <span className={`page-db__pin-label is-${label.side}`}>{pin.name}</span> : null}
              </button>
            )
          })}
          <span className="page-db__map-credit">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer noopener">
              © OpenStreetMap
            </a>
          </span>
        </div>
      ) : property ? (
        <p className="page-db__muted">No places with coordinates yet. Look up a place to add its coordinates.</p>
      ) : null}
      {data.unplaced.length > 0 ? (
        <div className="page-db__map-unplaced">
          <span className="page-db__muted">Without coordinates:</span>
          {data.unplaced.map((u) => (
            <button key={u.id} type="button" className="page-db__link-btn" onClick={() => props.onOpen(u.id)}>
              {u.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
