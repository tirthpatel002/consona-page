import type { JsonValue } from '../../editor/core/json'
import { CALCULATIONS, type Calculation } from '../types'

/** Widget row heights, in pixels. */
export const WIDGET_HEIGHTS = { short: 240, medium: 400, tall: 560 } as const
export type WidgetHeight = keyof typeof WIDGET_HEIGHTS

export const WIDGET_SPANS = ['third', 'half', 'full'] as const
export type WidgetSpan = (typeof WIDGET_SPANS)[number]

export const WIDGET_KINDS = ['view', 'kpi', 'text'] as const
export type WidgetKind = (typeof WIDGET_KINDS)[number]

/** One dashboard widget: a database view, KPI metric card, or lightweight text/heading block. */
export interface Widget {
  readonly id: string
  readonly databaseId: string
  /** Defaults to `'view'` when omitted. */
  readonly kind?: WidgetKind
  /** Pinned view; null means the database's first view. */
  readonly viewId?: string | null
  readonly height?: WidgetHeight
  readonly span?: WidgetSpan
  readonly title?: string
  readonly metricProperty?: string
  readonly metricFn?: Calculation
  readonly metricLabel?: string
  readonly textHeading?: string
  readonly textBody?: string
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const HEIGHT_NAMES = Object.keys(WIDGET_HEIGHTS) as readonly WidgetHeight[]

/** The widgets stored in a dashboard view's options under `widgets`. Bad entries are dropped. */
export function parseWidgets(raw: JsonValue | undefined): readonly Widget[] {
  if (!Array.isArray(raw)) return []
  const out: Widget[] = []
  for (const item of raw) {
    if (!isRecord(item) || typeof item.id !== 'string') continue
    const kind: WidgetKind | undefined =
      typeof item.kind === 'string' && (WIDGET_KINDS as readonly string[]).includes(item.kind)
        ? (item.kind as WidgetKind)
        : undefined
    const dbId = typeof item.databaseId === 'string' ? item.databaseId : kind === 'text' ? '' : null
    if (dbId === null) continue
    out.push({
      id: item.id,
      databaseId: dbId,
      ...(kind !== undefined ? { kind } : {}),
      ...(typeof item.viewId === 'string' || item.viewId === null ? { viewId: item.viewId } : {}),
      ...(typeof item.height === 'string' && (HEIGHT_NAMES as readonly string[]).includes(item.height)
        ? { height: item.height as WidgetHeight }
        : {}),
      ...(typeof item.span === 'string' && (WIDGET_SPANS as readonly string[]).includes(item.span)
        ? { span: item.span as WidgetSpan }
        : {}),
      ...(typeof item.title === 'string' && item.title !== '' ? { title: item.title } : {}),
      ...(typeof item.metricProperty === 'string' && item.metricProperty !== ''
        ? { metricProperty: item.metricProperty }
        : {}),
      ...(typeof item.metricFn === 'string' && (CALCULATIONS as readonly string[]).includes(item.metricFn)
        ? { metricFn: item.metricFn as Calculation }
        : {}),
      ...(typeof item.metricLabel === 'string' && item.metricLabel !== '' ? { metricLabel: item.metricLabel } : {}),
      ...(typeof item.textHeading === 'string' && item.textHeading !== '' ? { textHeading: item.textHeading } : {}),
      ...(typeof item.textBody === 'string' && item.textBody !== '' ? { textBody: item.textBody } : {}),
    })
  }
  return out
}

/** The widgets as a JSON value for the view's options. */
export function widgetsToJson(widgets: readonly Widget[]): JsonValue {
  return widgets.map((w) => ({
    id: w.id,
    databaseId: w.databaseId,
    ...(w.kind !== undefined ? { kind: w.kind } : {}),
    ...(w.viewId !== undefined ? { viewId: w.viewId } : {}),
    ...(w.height !== undefined ? { height: w.height } : {}),
    ...(w.span !== undefined ? { span: w.span } : {}),
    ...(w.title !== undefined && w.title !== '' ? { title: w.title } : {}),
    ...(w.metricProperty !== undefined && w.metricProperty !== '' ? { metricProperty: w.metricProperty } : {}),
    ...(w.metricFn !== undefined ? { metricFn: w.metricFn } : {}),
    ...(w.metricLabel !== undefined && w.metricLabel !== '' ? { metricLabel: w.metricLabel } : {}),
    ...(w.textHeading !== undefined && w.textHeading !== '' ? { textHeading: w.textHeading } : {}),
    ...(w.textBody !== undefined && w.textBody !== '' ? { textBody: w.textBody } : {}),
  }))
}

/** Pixel height for a widget. */
export function widgetHeight(widget: Widget): number {
  if (widget.kind === 'kpi' || widget.kind === 'text') return widget.height ? WIDGET_HEIGHTS[widget.height] : 160
  return WIDGET_HEIGHTS[widget.height ?? 'medium']
}
