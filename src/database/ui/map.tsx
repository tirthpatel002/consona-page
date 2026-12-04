import { MAX_ITEMS, mapData } from './mapModel'
import { useDatabaseHost } from './host'
import type { ViewBodyProps } from './views'
import { Select } from './select'

const W = 640
const H = 360
const PAD = 16

/** Map view: pins from a place property with coordinates on a simple equirectangular plot. No external tiles. */
export function MapView(props: ViewBodyProps) {
  const { view, schema, rows, locked } = props
  const places = schema.properties.filter((p) => p.type === 'place')
  const property = places.find((p) => p.id === view.options['mapProperty']) ?? places[0]
  const data = mapData(rows, property)
  const host = useDatabaseHost()
  const tiles =
    host?.renderMap && property && data.pins.length > 0
      ? host.renderMap({ pins: data.pins, onOpen: props.onOpen })
      : null
  const px = (x: number) => PAD + x * (W - PAD * 2)
  const py = (y: number) => PAD + y * (H - PAD * 2)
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
        <svg
          viewBox={`0 0 ${String(W)} ${String(H)}`}
          className="page-db__map-svg"
          role="img"
          aria-label="Map of places"
        >
          {[0.25, 0.5, 0.75].map((f) => (
            <g key={f} className="page-db__grid-lines">
              <line x1={PAD} x2={W - PAD} y1={py(f)} y2={py(f)} />
              <line x1={px(f)} x2={px(f)} y1={PAD} y2={H - PAD} />
            </g>
          ))}
          {data.pins.map((pin) => (
            <g
              key={pin.id}
              className="page-db__pin"
              role="button"
              tabIndex={0}
              onClick={() => props.onOpen(pin.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') props.onOpen(pin.id)
              }}
            >
              <circle cx={px(pin.x)} cy={py(pin.y)} r="7" className="page-db__pin-dot" />
              <circle cx={px(pin.x)} cy={py(pin.y)} r="2.5" className="page-db__pin-core" />
              <text
                x={pin.x > 0.7 ? px(pin.x) - 10 : px(pin.x) + 10}
                y={py(pin.y) + 4}
                textAnchor={pin.x > 0.7 ? 'end' : 'start'}
                className="page-db__pin-label"
              >
                {pin.name.length > 18 ? `${pin.name.slice(0, 17)}…` : pin.name}
              </text>
              <title>{`${pin.name}: ${pin.title}`}</title>
            </g>
          ))}
        </svg>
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
