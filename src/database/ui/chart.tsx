import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Popover } from '../../editor/core'
import { CHART_TYPES, chartData, donutSlices, niceMax, type ChartSort, type ChartType } from './chartModel'
import type { Calculation, Color, Property } from '../types'
import type { ViewBodyProps } from './views'
import { Select } from './select'
import { formatNumber } from './model'

const AGGREGATES: readonly Calculation[] = ['count', 'sum', 'average', 'median', 'min', 'max']
const AGG_LABELS: Record<string, string> = {
  count: 'Count',
  sum: 'Sum',
  average: 'Average',
  median: 'Median',
  min: 'Min',
  max: 'Max',
}
const PALETTES = ['default', 'ocean', 'warm', 'forest', 'mono'] as const
const PALETTE_LABELS: Record<(typeof PALETTES)[number], string> = {
  default: 'Default',
  ocean: 'Ocean',
  warm: 'Warm',
  forest: 'Forest',
  mono: 'Mono',
}
const DEFAULT_W = 560
const MIN_W = 260
const MAX_W = 640

const plain = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))

function optionColorFor(property: Property | undefined, key: string): Color | null {
  if (!property || !key) return null
  if (property.type === 'select' || property.type === 'multi_select' || property.type === 'status') {
    const opt = property.config.options.find((o) => o.id === key || o.name === key)
    if (opt && opt.color !== 'default') return opt.color
    if (property.type === 'status') {
      const grp = property.config.groups.find((g) => g.id === key || g.name === key)
      if (grp && grp.color !== 'default') return grp.color
    }
  }
  return null
}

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
  const stageRef = useRef<HTMLDivElement>(null)
  const [chartWidth, setChartWidth] = useState(DEFAULT_W)
  const [optionsOpen, setOptionsOpen] = useState(false)

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => {
      const measured = Math.floor(el.getBoundingClientRect().width)
      if (measured > 0) {
        const next = Math.max(MIN_W, Math.min(MAX_W, measured))
        setChartWidth((prev) => (Math.abs(prev - next) >= 2 ? next : prev))
      }
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const type: ChartType = (CHART_TYPES as readonly unknown[]).includes(view.options['chartType'])
    ? (view.options['chartType'] as ChartType)
    : 'bar'
  const fn = (AGGREGATES as readonly unknown[]).includes(view.options['aggregate'])
    ? (view.options['aggregate'] as Calculation)
    : 'count'
  const stacked = view.options['stacked'] === true && (type === 'bar' || type === 'hbar')
  const showDataLabels = view.options['showDataLabels'] === true
  const sortAxis: ChartSort =
    view.options['sortAxis'] === 'label' ||
    view.options['sortAxis'] === 'value_desc' ||
    view.options['sortAxis'] === 'value_asc'
      ? view.options['sortAxis']
      : 'none'
  const palette: (typeof PALETTES)[number] =
    typeof view.options['palette'] === 'string' && (PALETTES as readonly string[]).includes(view.options['palette'])
      ? (view.options['palette'] as (typeof PALETTES)[number])
      : 'default'
  const refLine =
    typeof view.options['referenceLine'] === 'number' && Number.isFinite(view.options['referenceLine'])
      ? view.options['referenceLine']
      : null

  const valueProp = schema.properties.find((p) => p.id === view.options['valueProperty'] && p.type === 'number')
  const numbers = schema.properties.filter((p) => p.type === 'number')
  const groupProp = view.group ? schema.properties.find((p) => p.id === view.group?.property) : undefined
  const subGroupProp = view.subGroup ? schema.properties.find((p) => p.id === view.subGroup?.property) : undefined

  const data = chartData(
    groups,
    rows,
    { ...(valueProp ? { property: valueProp } : {}), fn: valueProp ? fn : 'count' },
    { stacked, sortBy: sortAxis },
  )
  const axisMax = refLine !== null && refLine > data.max ? niceMax(refLine) : data.max
  const setOpt = (patch: Record<string, string | boolean | number | null>) => {
    const next: Record<string, unknown> = Object.fromEntries(
      Object.entries(view.options).filter(([k]) => patch[k] !== null),
    )
    for (const [k, v] of Object.entries(patch)) {
      if (v !== null) next[k] = v
    }
    props.onViewOptions?.(next as Record<string, ViewBodyProps['view']['options'][string]>)
  }
  const label = AGG_LABELS[fn] ?? `${fn.slice(0, 1).toUpperCase()}${fn.slice(1)}`
  const unit = valueProp && fn !== 'count' ? `${label} of ${valueProp.name}` : 'Rows'
  const num = (n: number) => (valueProp ? formatNumber(n, valueProp) : plain(n))

  const hasCustomOptions = sortAxis !== 'none' || palette !== 'default' || showDataLabels || refLine !== null

  const drillDown = (categoryIndex: number) => {
    if (!view.group || !props.onQuickFilter) return
    const key = data.categoryKeys[categoryIndex]
    if (key !== undefined && key !== '') props.onQuickFilter(view.group.property, key)
  }

  const seriesClass = (si: number, seriesKey: string, catKey?: string): string => {
    if (palette === 'default') {
      const optColor =
        data.series.length > 1
          ? optionColorFor(subGroupProp, seriesKey)
          : catKey !== undefined
            ? optionColorFor(groupProp, catKey)
            : null
      if (optColor) return `page-db__opt-${optColor}`
    }
    return `page-db__s${String(si % 8)}`
  }

  const svgW = chartWidth
  const svgH = svgW < 420 ? 228 : 252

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
    const stackedDonut = svgW < 390
    const legendItems = data.categories.slice(0, 12)
    const R = stackedDonut ? 74 : 84
    const r = stackedDonut ? 44 : 50
    const cx = stackedDonut ? svgW / 2 : 104
    const cy = stackedDonut ? 92 : 108
    const donutW = svgW
    const donutH = stackedDonut
      ? 188 + Math.ceil(legendItems.length / 2) * 20 + 8
      : Math.max(216, 24 + legendItems.length * 20 + 8)
    const pt = (a: number, rad: number) => `${String(cx + rad * Math.sin(a))} ${String(cy - rad * Math.cos(a))}`
    body = (
      <svg
        width={donutW}
        height={donutH}
        viewBox={`0 0 ${String(donutW)} ${String(donutH)}`}
        className="page-db__chart-svg"
        role="img"
        aria-label={`Donut chart of ${unit}`}
      >
        {slices.length === 1 && slices[0] ? (
          <circle
            cx={cx}
            cy={cy}
            r={(R + r) / 2}
            className={`${seriesClass(0, 'all', data.categoryKeys[0])} page-db__slice`}
            fill="none"
            strokeWidth={R - r}
            onClick={() => drillDown(0)}
          />
        ) : (
          slices.map((s) => (
            <path
              key={s.index}
              className={`${seriesClass(s.index, 'all', data.categoryKeys[s.index])} page-db__slice`}
              d={`M${pt(s.start, R)} A${String(R)} ${String(R)} 0 ${s.end - s.start > Math.PI ? 1 : 0} 1 ${pt(s.end, R)} L${pt(s.end, r)} A${String(r)} ${String(r)} 0 ${s.end - s.start > Math.PI ? 1 : 0} 0 ${pt(s.start, r)} Z`}
              onClick={() => drillDown(s.index)}
            >
              <title>{`${data.categories[s.index] ?? ''}: ${num(totals[s.index] ?? 0)}`}</title>
            </path>
          ))
        )}
        <g className="page-db__legend">
          {legendItems.map((c, i) => {
            const lx = stackedDonut ? (i % 2 === 0 ? 8 : Math.floor(donutW / 2) + 4) : 212
            const ly = stackedDonut ? 186 + Math.floor(i / 2) * 20 : 22 + i * 20
            const maxChars = stackedDonut ? 14 : 24
            const shortC = c.length > maxChars ? `${c.slice(0, maxChars - 1)}…` : c
            return (
              <g
                key={c + String(i)}
                transform={`translate(${String(lx)} ${String(ly)})`}
                onClick={() => drillDown(i)}
                style={{ cursor: view.group ? 'pointer' : undefined }}
              >
                <rect width="10" height="10" rx="2" className={seriesClass(i, 'all', data.categoryKeys[i])} />
                <text x="16" y="9">{`${shortC} (${num(totals[i] ?? 0)})`}</text>
              </g>
            )
          })}
        </g>
      </svg>
    )
  } else {
    const horizontal = type === 'hbar'
    const n = Math.max(1, data.categories.length)
    const ticks = [0, 0.5, 1].map((f) => f * axisMax)
    const maxTickChars = Math.max(2, ...ticks.map((t) => num(t).length))
    const maxCatChars = Math.min(13, Math.max(4, ...data.categories.map((c) => c.length)))
    const padL = horizontal
      ? Math.max(62, Math.min(108, Math.ceil(maxCatChars * 6.5) + 12))
      : Math.max(38, Math.min(80, Math.ceil(maxTickChars * 6.6) + 12))
    const pad = { l: padL, r: 12, t: 28, b: 34 }
    const plotW = Math.max(120, svgW - pad.l - pad.r)
    const plotH = Math.max(100, svgH - pad.t - pad.b)
    const scale = (v: number) => (v / axisMax) * (horizontal ? plotW : plotH)
    const band = (horizontal ? plotH : plotW) / n
    const sc = data.series.length
    const barSize = stacked ? Math.max(6, Math.min(56, band * 0.62)) : Math.max(4, Math.min(56, (band * 0.64) / sc))
    const barRadius = Math.min(4, barSize / 2)
    const maxLabelChars = horizontal ? 13 : Math.max(6, Math.floor((band - 2) / 5.7))

    body = (
      <>
        <svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${String(svgW)} ${String(svgH)}`}
          className="page-db__chart-svg"
          role="img"
          aria-label={`${type} chart of ${unit}`}
        >
          <text className="page-db__axis-label" x={pad.l + plotW} y={14} textAnchor="end">
            {unit}
          </text>
          {ticks.map((t) => {
            const p = horizontal ? pad.l + scale(t) : pad.t + plotH - scale(t)
            return (
              <g key={t}>
                <line
                  className="page-db__grid"
                  x1={horizontal ? p : pad.l}
                  x2={horizontal ? p : pad.l + plotW}
                  y1={horizontal ? pad.t : p}
                  y2={horizontal ? pad.t + plotH : p}
                />
                <text
                  className="page-db__tick"
                  x={horizontal ? p : pad.l - 6}
                  y={horizontal ? svgH - pad.b + 16 : p + 3.5}
                  textAnchor={horizontal ? 'middle' : 'end'}
                >
                  {num(t)}
                </text>
              </g>
            )
          })}
          {refLine !== null ? (
            <g className="page-db__chart-refline">
              {horizontal ? (
                <>
                  <line
                    x1={pad.l + scale(refLine)}
                    x2={pad.l + scale(refLine)}
                    y1={pad.t}
                    y2={pad.t + plotH}
                    strokeDasharray="4 3"
                  />
                  <text x={pad.l + scale(refLine) + 4} y={pad.t + 11} className="page-db__tick">
                    Target: {num(refLine)}
                  </text>
                </>
              ) : (
                <>
                  <line
                    x1={pad.l}
                    x2={pad.l + plotW}
                    y1={pad.t + plotH - scale(refLine)}
                    y2={pad.t + plotH - scale(refLine)}
                    strokeDasharray="4 3"
                  />
                  <text
                    x={pad.l + plotW}
                    y={pad.t + plotH - scale(refLine) - 5}
                    textAnchor="end"
                    className="page-db__tick"
                  >
                    Target: {num(refLine)}
                  </text>
                </>
              )}
            </g>
          ) : null}
          {type === 'line' || type === 'area'
            ? data.series.map((s, si) => {
                const coords = s.values.map((v, i) => ({
                  x: pad.l + band * (i + 0.5),
                  y: pad.t + plotH - scale(v),
                  v,
                }))
                const pts = coords.map((pt) => `${String(pt.x)},${String(pt.y)}`)
                const areaPath =
                  type === 'area' && coords.length > 0
                    ? `M${String(coords[0]?.x ?? pad.l)},${String(pad.t + plotH)} ` +
                      coords.map((pt) => `L${String(pt.x)},${String(pt.y)}`).join(' ') +
                      ` L${String(coords[coords.length - 1]?.x ?? pad.l)},${String(pad.t + plotH)} Z`
                    : null
                return (
                  <g key={s.label} className={`page-db__line ${seriesClass(si, s.key)}`}>
                    {areaPath ? <path className="page-db__area" d={areaPath} /> : null}
                    <polyline points={pts.join(' ')} fill="none" />
                    {coords.map((pt, i) => (
                      <g key={i}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r="3.5"
                          onClick={() => drillDown(i)}
                          style={{ cursor: view.group ? 'pointer' : undefined }}
                        >
                          <title>{`${data.categories[i] ?? ''}${sc > 1 ? ` / ${s.label}` : ''}: ${num(pt.v)}`}</title>
                        </circle>
                        {showDataLabels ? (
                          <text className="page-db__data-label" x={pt.x} y={pt.y - 7} textAnchor="middle">
                            {num(pt.v)}
                          </text>
                        ) : null}
                      </g>
                    ))}
                  </g>
                )
              })
            : stacked
              ? data.categories.map((_, i) => {
                  let acc = 0
                  const barOffset = (band - barSize) / 2
                  return data.series.map((s, si) => {
                    const v = Math.max(0, s.values[i] ?? 0)
                    const start = acc
                    acc += v
                    const len = scale(v)
                    const x = horizontal ? pad.l + scale(start) : pad.l + band * i + barOffset
                    const y = horizontal ? pad.t + band * i + barOffset : pad.t + plotH - scale(acc)
                    return (
                      <g key={`${s.label}${String(i)}`}>
                        <rect
                          className={`page-db__bar ${seriesClass(si, s.key, data.categoryKeys[i])}`}
                          x={x}
                          y={y}
                          width={horizontal ? len : barSize}
                          height={horizontal ? barSize : len}
                          rx={si === data.series.length - 1 ? Math.min(barRadius, len / 2) : 0}
                          onClick={() => drillDown(i)}
                          style={{ cursor: view.group ? 'pointer' : undefined }}
                        >
                          <title>{`${data.categories[i] ?? ''}${sc > 1 ? ` / ${s.label}` : ''}: ${num(v)}`}</title>
                        </rect>
                        {showDataLabels && si === data.series.length - 1 && acc > 0 ? (
                          <text
                            className="page-db__data-label"
                            x={horizontal ? pad.l + scale(acc) + 5 : x + barSize / 2}
                            y={horizontal ? y + barSize / 2 + 3.5 : y - 5}
                            textAnchor={horizontal ? 'start' : 'middle'}
                          >
                            {num(acc)}
                          </text>
                        ) : null}
                      </g>
                    )
                  })
                })
              : data.series.map((s, si) => {
                  const groupTotal = barSize * sc
                  const groupStart = (band - groupTotal) / 2
                  return s.values.map((v, i) => {
                    const off = groupStart + si * barSize
                    const len = scale(Math.max(0, v))
                    const x = horizontal ? pad.l : pad.l + band * i + off
                    const y = horizontal ? pad.t + band * i + off : pad.t + plotH - len
                    return (
                      <g key={`${s.label}${String(i)}`}>
                        <rect
                          className={`page-db__bar ${seriesClass(si, s.key, data.categoryKeys[i])}`}
                          x={x}
                          y={y}
                          width={horizontal ? len : barSize}
                          height={horizontal ? barSize : len}
                          rx={Math.min(barRadius, len / 2)}
                          onClick={() => drillDown(i)}
                          style={{ cursor: view.group ? 'pointer' : undefined }}
                        >
                          <title>{`${data.categories[i] ?? ''}${sc > 1 ? ` / ${s.label}` : ''}: ${num(v)}`}</title>
                        </rect>
                        {showDataLabels && v > 0 ? (
                          <text
                            className="page-db__data-label"
                            x={horizontal ? x + len + 5 : x + barSize / 2}
                            y={horizontal ? y + barSize / 2 + 3.5 : y - 5}
                            textAnchor={horizontal ? 'start' : 'middle'}
                          >
                            {num(v)}
                          </text>
                        ) : null}
                      </g>
                    )
                  })
                })}
          {data.categories.map((c, i) => (
            <text
              key={c + String(i)}
              className="page-db__tick"
              x={horizontal ? pad.l - 6 : pad.l + band * (i + 0.5)}
              y={horizontal ? pad.t + band * (i + 0.5) + 3.5 : svgH - pad.b + 16}
              textAnchor={horizontal ? 'end' : 'middle'}
            >
              {c.length > maxLabelChars ? `${c.slice(0, maxLabelChars - 1)}…` : c}
            </text>
          ))}
        </svg>
        {data.series.length > 1 ? (
          <div className="page-db__chart-legend" role="list" aria-label="Chart legend">
            {data.series.map((s, si) => (
              <span key={s.key} className="page-db__chart-legend-item" role="listitem">
                <span className={`page-db__chart-swatch ${seriesClass(si, s.key)}`} aria-hidden="true" />
                <span>{s.label}</span>
              </span>
            ))}
          </div>
        ) : null}
      </>
    )
  }

  return (
    <div ref={stageRef} className="page-db__chart" data-type={type} data-palette={palette}>
      <div className="page-db__cal-head page-db__chart-head">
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
              {AGG_LABELS[a] ?? a}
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
        {(type === 'bar' || type === 'hbar') && data.series.length > 1 && !locked ? (
          <button
            type="button"
            className={`page-db__btn${stacked ? ' is-active' : ''}`}
            aria-pressed={stacked}
            onClick={() => setOpt({ stacked: !stacked })}
          >
            {stacked ? 'Stacked' : 'Grouped'}
          </button>
        ) : null}
        {type !== 'number' && !locked ? (
          <Popover
            label="Chart options"
            open={optionsOpen}
            onOpenChange={setOptionsOpen}
            className="page-db__pop"
            trigger={({ open, toggle }) => (
              <button
                type="button"
                className={`page-db__btn page-db__chart-opts-btn${open || hasCustomOptions ? ' is-active' : ''}`}
                aria-label="Chart options"
                aria-expanded={open}
                onClick={toggle}
              >
                <SlidersHorizontal size={13} aria-hidden="true" />
                <span>Options</span>
              </button>
            )}
          >
            <div className="page-db__chart-opts-pop">
              <label className="page-db__chart-opt-row">
                <span className="page-db__chart-opt-label">Sort</span>
                <Select
                  aria-label="Chart axis sort"
                  value={sortAxis}
                  onChange={(e) => setOpt({ sortAxis: e.currentTarget.value })}
                >
                  <option value="none">Group order</option>
                  <option value="label">A → Z</option>
                  <option value="value_desc">High → Low</option>
                  <option value="value_asc">Low → High</option>
                </Select>
              </label>
              <label className="page-db__chart-opt-row">
                <span className="page-db__chart-opt-label">Palette</span>
                <Select
                  aria-label="Chart palette"
                  value={palette}
                  onChange={(e) => setOpt({ palette: e.currentTarget.value })}
                >
                  {PALETTES.map((p) => (
                    <option key={p} value={p}>
                      {PALETTE_LABELS[p]}
                    </option>
                  ))}
                </Select>
              </label>
              {type !== 'donut' ? (
                <>
                  <label className="page-db__check page-db__chart-opt-check">
                    <input
                      type="checkbox"
                      aria-label="Show data labels"
                      checked={showDataLabels}
                      onChange={(e) => setOpt({ showDataLabels: e.currentTarget.checked })}
                    />
                    <span>Show data labels</span>
                  </label>
                  <label className="page-db__chart-opt-row">
                    <span className="page-db__chart-opt-label">Target</span>
                    <input
                      type="number"
                      className="page-db__input page-db__chart-refinput"
                      aria-label="Reference target line"
                      placeholder="None"
                      defaultValue={refLine ?? ''}
                      onBlur={(e) => {
                        const raw = e.currentTarget.value.trim()
                        if (raw === '') setOpt({ referenceLine: null })
                        else if (Number.isFinite(Number(raw))) setOpt({ referenceLine: Number(raw) })
                      }}
                    />
                  </label>
                </>
              ) : null}
            </div>
          </Popover>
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
