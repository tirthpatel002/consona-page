import { Maximize2, Minus, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { isHttpUrl } from '../properties'
import type { Color, Property, StoredRow } from '../types'
import { CellDisplay } from './cells'
import { clusterPins, MAX_ITEMS, mapData, type PlacedPin } from './mapModel'
import { boundsOf, fitZoom, MAX_ZOOM, MIN_ZOOM, placeLabels, tilesFor, worldPoint, type LatLng } from './mapTiles'
import { useDatabaseHost } from './host'
import { rowIconNode } from './rowIcon'
import type { ViewBodyProps } from './views'
import { Select } from './select'

/** The tile layer a host can override; the default needs no key. */
const DEFAULT_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

function pinColorOf(row: StoredRow, colorProp: Property | undefined): Color | null {
  if (!colorProp) return null
  const val = row.values[colorProp.id]
  if (colorProp.type === 'select' || colorProp.type === 'status') {
    const opt = colorProp.config.options.find((o) => o.id === val)
    return opt && opt.color !== 'default' ? opt.color : null
  }
  if (colorProp.type === 'multi_select' && Array.isArray(val) && val.length > 0) {
    const opt = colorProp.config.options.find((o) => o.id === val[0])
    return opt && opt.color !== 'default' ? opt.color : null
  }
  return null
}

/** Interactive map view: pan, zoom (+/-/wheel/fit-all), clustering, click-pin preview cards, and option pin coloring. */
export function MapView(props: ViewBodyProps) {
  const { view, schema, rows, columns, locked } = props
  const places = schema.properties.filter((p) => p.type === 'place')
  const property = places.find((p) => p.id === view.options['mapProperty']) ?? places[0]
  const colorProps = schema.properties.filter(
    (p) => p.type === 'status' || p.type === 'select' || p.type === 'multi_select',
  )
  const colorPropId =
    typeof view.options['pinColorProperty'] === 'string' ? view.options['pinColorProperty'] : (colorProps[0]?.id ?? '')
  const colorProp = colorProps.find((p) => p.id === colorPropId)
  const base = mapData(rows, property)
  const rowById = new Map(rows.map((r) => [r.id, r]))
  const host = useDatabaseHost()
  const tiles =
    host?.renderMap && property && base.pins.length > 0
      ? host.renderMap({ pins: base.pins, onOpen: props.onOpen })
      : null

  const frame = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ w: 720, h: 400 })
  const [camera, setCamera] = useState<{ zoom: number; center: LatLng; panX: number; panY: number } | null>(null)
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null)
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null)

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
  const autoZoom = bounds ? fitZoom(bounds, size.w, size.h) : 2
  const autoCenter: LatLng = bounds
    ? { lat: (bounds.min.lat + bounds.max.lat) / 2, lng: (bounds.min.lng + bounds.max.lng) / 2 }
    : { lat: 0, lng: 0 }

  const activeZoom = camera?.zoom ?? autoZoom
  const activeCenter = camera?.center ?? autoCenter
  const panX = camera?.panX ?? 0
  const panY = camera?.panY ?? 0

  const centreWorld = worldPoint(activeCenter, activeZoom)
  const origin = { x: centreWorld.x - size.w / 2 - panX, y: centreWorld.y - size.h / 2 - panY }
  const placedPins: PlacedPin[] = base.pins.map((pin) => {
    const at = worldPoint({ lat: pin.lat, lng: pin.lng }, activeZoom)
    const r = rowById.get(pin.id)
    return {
      ...pin,
      px: at.x - origin.x,
      py: at.y - origin.y,
      color: r ? pinColorOf(r, colorProp) : null,
    }
  })

  // Cluster overlapping pins at lower zoom levels; at zoom >= 14 show individual pins.
  const clusters =
    activeZoom < 14
      ? clusterPins(placedPins, 30)
      : placedPins.map((p) => ({
          id: p.id,
          px: p.px,
          py: p.py,
          lat: p.lat,
          lng: p.lng,
          pins: [p],
        }))

  const soloPins = clusters.filter((c) => c.pins.length === 1).map((c) => c.pins[0] as PlacedPin)
  const labels = placeLabels(
    soloPins.map((p) => ({ x: p.px, y: p.py, text: p.name })),
    { frame: { width: size.w, height: size.h } },
  )
  const labelById = new Map(soloPins.map((p, i) => [p.id, labels[i]]))

  const tileList = bounds ? tilesFor(origin, size.w, size.h, activeZoom) : []
  const selectedPin = selectedPinId ? (placedPins.find((p) => p.id === selectedPinId) ?? null) : null
  const selectedRow = selectedPin ? (rowById.get(selectedPin.id) ?? null) : null
  const popupCols = columns
    .filter((c) => c.visible && c.property.type !== 'title' && c.property.id !== property?.id)
    .slice(0, 4)

  const zoomBy = (delta: number, focusCenter?: LatLng) => {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, activeZoom + delta))
    setCamera({
      zoom: nextZoom,
      center: focusCenter ?? activeCenter,
      panX: focusCenter ? 0 : panX,
      panY: focusCenter ? 0 : panY,
    })
  }
  const fitAll = () => {
    setCamera(null)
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
        {colorProps.length > 0 && !locked ? (
          <Select
            aria-label="Pin color property"
            value={colorProp?.id ?? ''}
            onChange={(e) => props.onViewOptions?.({ ...view.options, pinColorProperty: e.currentTarget.value })}
          >
            <option value="">Default pin color</option>
            {colorProps.map((p) => (
              <option key={p.id} value={p.id}>
                Color: {p.name}
              </option>
            ))}
          </Select>
        ) : null}
        {base.overCap > 0 ? (
          <span className="page-db__muted">
            Showing the first {MAX_ITEMS} places with coordinates ({base.overCap} more not shown).
          </span>
        ) : null}
      </div>
      {tiles ? (
        <div className="page-db__map-tiles">{tiles}</div>
      ) : property && placedPins.length > 0 ? (
        <div
          className="page-db__tilemap"
          ref={frame}
          role="region"
          aria-label="Map of places"
          data-zoom={activeZoom}
          onPointerDown={(e) => {
            if ((e.target as Element).closest('button, a, .page-db__map-popup')) return
            dragRef.current = { x: e.clientX, y: e.clientY, panX, panY, moved: false }
            e.currentTarget.setPointerCapture?.(e.pointerId)
          }}
          onPointerMove={(e) => {
            const drag = dragRef.current
            if (!drag) return
            const dx = e.clientX - drag.x
            const dy = e.clientY - drag.y
            if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true
            setCamera({ zoom: activeZoom, center: activeCenter, panX: drag.panX + dx, panY: drag.panY + dy })
          }}
          onPointerUp={() => {
            dragRef.current = null
          }}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) < 4) return
            e.preventDefault()
            zoomBy(e.deltaY < 0 ? 1 : -1)
          }}
        >
          {tileList.map((tile) => (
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
          {clusters.map((cluster) => {
            if (cluster.pins.length > 1) {
              return (
                <button
                  key={cluster.id}
                  type="button"
                  className="page-db__pin page-db__pin--cluster"
                  style={{ left: cluster.px, top: cluster.py }}
                  aria-label={`Cluster of ${String(cluster.pins.length)} places — zoom in`}
                  title={cluster.pins.map((p) => p.name).join(', ')}
                  onClick={() => {
                    setSelectedPinId(null)
                    zoomBy(2, { lat: cluster.lat, lng: cluster.lng })
                  }}
                >
                  <span className="page-db__cluster-badge">{cluster.pins.length}</span>
                </button>
              )
            }
            const pin = cluster.pins[0] as PlacedPin
            const label = labelById.get(pin.id)
            return (
              <button
                key={pin.id}
                type="button"
                className={`page-db__pin${selectedPinId === pin.id ? ' is-selected' : ''}`}
                data-color={pin.color ?? 'default'}
                style={{ left: pin.px, top: pin.py }}
                onClick={() => setSelectedPinId((cur) => (cur === pin.id ? null : pin.id))}
                title={`${pin.name}: ${pin.title}`}
              >
                <span className="page-db__pin-dot" />
                {label?.show ? <span className={`page-db__pin-label is-${label.side}`}>{pin.name}</span> : null}
              </button>
            )
          })}

          {selectedPin && selectedRow ? (
            <div
              className="page-db__map-popup"
              role="dialog"
              aria-label={`Preview for ${selectedPin.title || selectedPin.name}`}
            >
              <div className="page-db__map-popup-head">
                <strong className="page-db__map-popup-title">
                  {selectedRow.icon ? (
                    <span className="page-db__row-icon" aria-hidden="true">
                      {rowIconNode(selectedRow.icon)}
                    </span>
                  ) : null}
                  {selectedPin.title || 'Untitled'}
                </strong>
                <button
                  type="button"
                  className="page-db__icon-btn"
                  aria-label="Close pin preview"
                  onClick={() => setSelectedPinId(null)}
                >
                  <X size={13} />
                </button>
              </div>
              <div className="page-db__map-popup-place page-db__muted">
                {selectedPin.name}
                {selectedPin.address ? ` · ${selectedPin.address}` : ''}
              </div>
              {popupCols.length > 0 ? (
                <div className="page-db__map-popup-props">
                  {popupCols.map((c) => {
                    const v = selectedRow.values[c.property.id]
                    if (v === undefined || v === null || v === '') return null
                    return (
                      <div key={c.property.id} className="page-db__map-popup-prop">
                        <span className="page-db__muted">{c.property.name}</span>
                        <CellDisplay property={c.property} row={selectedRow} />
                      </div>
                    )
                  })}
                </div>
              ) : null}
              <button
                type="button"
                className="page-db__btn page-db__btn--primary"
                onClick={() => props.onOpen(selectedPin.id)}
              >
                Open
              </button>
            </div>
          ) : null}

          <div className="page-db__map-controls" role="group" aria-label="Map zoom controls">
            <button
              type="button"
              className="page-db__map-ctrl"
              aria-label="Zoom in"
              disabled={activeZoom >= MAX_ZOOM}
              onClick={() => zoomBy(1)}
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              className="page-db__map-ctrl"
              aria-label="Zoom out"
              disabled={activeZoom <= MIN_ZOOM}
              onClick={() => zoomBy(-1)}
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="page-db__map-ctrl"
              aria-label="Fit all pins"
              title="Fit all pins"
              onClick={fitAll}
            >
              <Maximize2 size={13} />
            </button>
          </div>

          <span className="page-db__map-credit">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer noopener">
              © OpenStreetMap
            </a>
          </span>
        </div>
      ) : property ? (
        <p className="page-db__muted">No places with coordinates yet. Look up a place to add its coordinates.</p>
      ) : null}
      {base.unplaced.length > 0 ? (
        <div className="page-db__map-unplaced">
          <span className="page-db__muted">Without coordinates:</span>
          {base.unplaced.map((u) => (
            <button key={u.id} type="button" className="page-db__link-btn" onClick={() => props.onOpen(u.id)}>
              {u.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
