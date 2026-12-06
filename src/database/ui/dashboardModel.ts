import type { JsonValue } from '../../editor/core/json'

/** Widget row heights, in pixels. */
export const WIDGET_HEIGHTS = { short: 240, medium: 400, tall: 560 } as const
export type WidgetHeight = keyof typeof WIDGET_HEIGHTS

/** One dashboard widget: a database (and optionally one of its views) at a row height. */
export interface Widget {
  readonly id: string
  readonly databaseId: string
  /** Pinned view; null means the database's first view. */
  readonly viewId?: string | null
  readonly height?: WidgetHeight
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const HEIGHT_NAMES = Object.keys(WIDGET_HEIGHTS) as readonly WidgetHeight[]

/** The widgets stored in a dashboard view's options under `widgets`. Bad entries are dropped. */
export function parseWidgets(raw: JsonValue | undefined): readonly Widget[] {
  if (!Array.isArray(raw)) return []
  const out: Widget[] = []
  for (const item of raw) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.databaseId !== 'string') continue
    out.push({
      id: item.id,
      databaseId: item.databaseId,
      ...(typeof item.viewId === 'string' || item.viewId === null ? { viewId: item.viewId } : {}),
      ...(typeof item.height === 'string' && (HEIGHT_NAMES as readonly string[]).includes(item.height)
        ? { height: item.height as WidgetHeight }
        : {}),
    })
  }
  return out
}

/** The widgets as a JSON value for the view's options. */
export function widgetsToJson(widgets: readonly Widget[]): JsonValue {
  return widgets.map((w) => ({
    id: w.id,
    databaseId: w.databaseId,
    ...(w.viewId !== undefined ? { viewId: w.viewId } : {}),
    ...(w.height !== undefined ? { height: w.height } : {}),
  }))
}

/** Pixel height for a widget. */
export function widgetHeight(widget: Widget): number {
  return WIDGET_HEIGHTS[widget.height ?? 'medium']
}
