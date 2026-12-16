import { useState, type ReactNode } from 'react'
import { CHART_TYPES, chartData, donutSlices, type ChartType } from './chartModel'
import type { Calculation } from '../types'
import type { ViewBodyProps } from './views'
import { Select } from './select'
import { formatNumber } from './model'

const AGGREGATES: readonly Calculation[] = ['count', 'sum', 'average', 'median', 'min', 'max']
const W = 560
const H = 260
// Left padding fits a formatted currency tick ($500,000) without clipping it.
const PAD = { l: 68, r: 12, t: 22, b: 40 }

const plain = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))

/** Shows a bubble next to the pointer with the text of the hovered mark's <title> (kept for screen readers). */
function Tip({ children }: { readonly children: ReactNode }) {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null)
  return (
    <div
      className="page-db__chart-wrap"
      onMouseMove={(e) => {
        const mark = (e.target as Element).closest('rect.page-db__bar, circle, path.page-db__slice')
        const text = [...(mark?.children ?? [])].find((c) => c.tagName.toLowerCase() === 'title')?.textContent
        const box = e.currentTarget.getBoundingClientRect()
        setTip(text ? { x: e.clientX - box.left, y: e.clientY - box.top, text } : null)
      }}
      onMouseLeave={() => {
        setTip(null)
      }}
    >
      {children}
      {tip ? (
        <div className="page-db__chart-tip" role="status" style={{ left: tip.x + 12, top: tip.y + 12 }}>
          {tip.text}
        </div>
      ) : null}
    </div>
  )
}

export function ChartView(props: ViewBodyProps) {
  const { view, schema, rows, groups, locked } = props
  const type: ChartType = (CHART_TYPES as readonly unknown[]).includes(view.options['chartType'])
    ? (view.options['chartType'] as ChartType)
    : 'bar'
  const fn = (AGGREGATES as readonly unknown[]).includes(view.options['aggregate'])
    ? (view.options['aggregate'] as Calculation)
    : 'count'
  const valueProp = schema.properties.find((p) => p.id === view.options['valueProperty'] && p.type === 'number')
  const numbers = schema.properties.filter((p) => p.type === 'number')
  const data = chartData(groups, rows, { ...(valueProp ? { property: valueProp } : {}), fn: valueProp ? fn : 'count' })
  const setOpt = (patch: Record<string, string>) => {
    props.onViewOptions?.({ ...view.options, ...patch })
  }
  const label = `${fn.slice(0, 1).toUpperCase()}${fn.slice(1)}`
  const unit = valueProp && fn !== 'count' ? `${label} of ${valueProp.name}` : 'Rows'
  // Axis and tooltip numbers read the way the column itself reads them (currency, commas, percent).
  const num = (n: number) => (valueProp ? formatNumber(n, valueProp) : plain(n))

  let body
  if (type === 'number') {
    body = (
      <div className="page-db__chart-number" aria-label={unit}>
        <span className="page-db__chart-big">{num(data.total)}</span>
        <span className="page-db__muted">{unit}</span>
      </div>
    )
  } else if (type === 'donut') {
    const totals = data.categories.map((_, i) => data.series.reduce((s, x) => s + (x.values[i] ?? 0), 0))
    const slices = donutSlices(totals)
    const R = 90
    const r = 52
    const pt = (a: number, rad: number) => `${String(130 + rad * Math.sin(a))} ${String(110 - rad * Math.cos(a))}`
    body = (
      <svg viewBox="0 0 400 220" className="page-db__chart-svg" role="img" aria-label={`Donut chart of ${unit}`}>
        {slices.length === 1 && slices[0] ? (
          <circle cx="130" cy="110" r={(R + r) / 2} className={`page-db__s0`} fill="none" strokeWidth={R - r} />
        ) : (
          slices.map((s) => (
            <path
              key={s.index}
              className={`page-db__s${String(s.index % 8)} page-db__slice`}
              d={`M${pt(s.start, R)} A${String(R)} ${String(R)} 0 ${s.end - s.start > Math.PI ? 1 : 0} 1 ${pt(s.end, R)} L${pt(s.end, r)} A${String(r)} ${String(r)} 0 ${s.end - s.start > Math.PI ? 1 : 0} 0 ${pt(s.start, r)} Z`}
            >
              <title>{`${data.categories[s.index] ?? ''}: ${num(totals[s.index] ?? 0)}`}</title>
            </path>
          ))
        )}
        <g className="page-db__legend">
          {data.categories.slice(0, 12).map((c, i) => (
            <g key={c + String(i)} transform={`translate(250 ${String(20 + i * 16)})`}>
              <rect width="10" height="10" className={`page-db__s${String(i % 8)}`} />
              <text x="16" y="9">{`${c} (${num(totals[i] ?? 0)})`}</text>
            </g>
          ))}
        </g>
      </svg>
    )
  } else {
    const horizontal = type === 'hbar'
    const n = Math.max(1, data.categories.length)
    const plotW = W - PAD.l - PAD.r
    const plotH = H - PAD.t - PAD.b
    const scale = (v: number) => (v / data.max) * (horizontal ? plotW : plotH)
    const band = (horizontal ? plotH : plotW) / n
    const sc = data.series.length
    const barSize = Math.max(2, (band * 0.7) / sc)
    const ticks = [0, 0.5, 1].map((f) => f * data.max)
    body = (
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        className="page-db__chart-svg"
        role="img"
        aria-label={`${type} chart of ${unit}`}
      >
        <text className="page-db__axis-label" x={PAD.l + plotW} y={12} textAnchor="end">
          {unit}
        </text>
        {ticks.map((t) => {
          const p = horizontal ? PAD.l + scale(t) : PAD.t + plotH - scale(t)
          return (
            <g key={t}>
              <line
                className="page-db__grid"
                x1={horizontal ? p : PAD.l}
                x2={horizontal ? p : PAD.l + plotW}
                y1={horizontal ? PAD.t : p}
                y2={horizontal ? PAD.t + plotH : p}
              />
              <text
                className="page-db__tick"
                x={horizontal ? p : PAD.l - 4}
                y={horizontal ? H - PAD.b + 14 : p + 3}
                textAnchor={horizontal ? 'middle' : 'end'}
              >
                {num(t)}
              </text>
            </g>
          )
        })}
        {type === 'line'
          ? data.series.map((s, si) => {
              const pts = s.values.map(
                (v, i) => `${String(PAD.l + band * (i + 0.5))},${String(PAD.t + plotH - scale(v))}`,
              )
              return (
                <g key={s.label} className={`page-db__line page-db__s${String(si % 8)}`}>
                  <polyline points={pts.join(' ')} fill="none" />
                  {s.values.map((v, i) => (
                    <circle key={i} cx={PAD.l + band * (i + 0.5)} cy={PAD.t + plotH - scale(v)} r="3">
                      <title>{`${data.categories[i] ?? ''}: ${num(v)}`}</title>
                    </circle>
                  ))}
                </g>
              )
            })
          : data.series.map((s, si) =>
              s.values.map((v, i) => {
                const off = band * 0.15 + si * barSize
                const len = scale(Math.max(0, v))
                return (
                  <rect
                    key={`${s.label}${String(i)}`}
                    className={`page-db__bar page-db__s${String(si % 8)}`}
                    x={horizontal ? PAD.l : PAD.l + band * i + off}
                    y={horizontal ? PAD.t + band * i + off : PAD.t + plotH - len}
                    width={horizontal ? len : barSize}
                    height={horizontal ? barSize : len}
                  >
                    <title>{`${data.categories[i] ?? ''}${sc > 1 ? ` / ${s.label}` : ''}: ${num(v)}`}</title>
                  </rect>
                )
              }),
            )}
        {data.categories.map((c, i) => (
          <text
            key={c + String(i)}
            className="page-db__tick"
            x={horizontal ? PAD.l - 4 : PAD.l + band * (i + 0.5)}
            y={horizontal ? PAD.t + band * (i + 0.5) + 3 : H - PAD.b + 14}
            textAnchor={horizontal ? 'end' : 'middle'}
          >
            {c.length > 12 ? `${c.slice(0, 11)}…` : c}
          </text>
        ))}
      </svg>
    )
  }

  return (
    <div className="page-db__chart" data-type={type}>
      <div className="page-db__cal-head">
        <Select
          aria-label="Chart type"
          value={type}
          disabled={locked}
          onChange={(e) => setOpt({ chartType: e.currentTarget.value })}
        >
          {CHART_TYPES.map((t) => (
            <option key={t} value={t}>
              {t === 'hbar' ? 'Horizontal bar' : t[0]?.toUpperCase() + t.slice(1)}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Chart value"
          value={valueProp ? fn : 'count'}
          disabled={locked || numbers.length === 0}
          onChange={(e) => setOpt({ aggregate: e.currentTarget.value })}
        >
          {AGGREGATES.filter((a) => a === 'count' || valueProp).map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </Select>
        {numbers.length ? (
          <Select
            aria-label="Chart value property"
            value={valueProp?.id ?? ''}
            disabled={locked}
            onChange={(e) =>
              setOpt({
                valueProperty: e.currentTarget.value,
                ...(e.currentTarget.value && fn === 'count' ? { aggregate: 'sum' } : {}),
              })
            }
          >
            <option value="">Row count</option>
            {numbers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        ) : null}
        {!view.group ? (
          <span className="page-db__muted">Group by a property (Group tab) to split the chart.</span>
        ) : null}
        {data.truncated ? (
          <span className="page-db__muted">Showing the first 200 groups and 50 sub-groups.</span>
        ) : null}
      </div>
      <Tip>{body}</Tip>
    </div>
  )
}
