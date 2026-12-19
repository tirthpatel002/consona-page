import { createElement, type ComponentType, type ReactNode } from 'react'
import type { DateValue, StoredRow } from '../types'
import { CHIP_ACCENT_HEX, toLocalIsoDate } from './gantt'
import type { TimelineSlotProps } from './host'

export interface InterfaceGanttOptions {
  readonly rowHeight?: number
  readonly maxHeight?: string | number
  readonly showToolbar?: boolean
  readonly showRail?: boolean
}

function resolveColorHex(props: TimelineSlotProps, row: StoredRow): string | undefined {
  const colorProp = props.colorProperty
  if (!colorProp || (colorProp.type !== 'select' && colorProp.type !== 'status')) return undefined
  const raw = row.values[colorProp.id]
  if (typeof raw !== 'string') return undefined
  const opt = colorProp.config.options.find((o) => o.id === raw)
  return opt ? CHIP_ACCENT_HEX[opt.color] : undefined
}

function mapViewRange(zoom: unknown): 'day' | 'week' | 'month' | 'quarter' {
  if (zoom === 'day' || zoom === 'week' || zoom === 'month' || zoom === 'quarter') return zoom
  if (zoom === 'year') return 'quarter'
  return 'month'
}

/**
 * Builds a `renderTimeline` slot for `DatabaseHost` from a host-provided Gantt component
 * (such as `Gantt` from `@consona/interface-gantt`), without adding any package dependency to `consona-page`.
 *
 *   import { Gantt } from '@consona/interface-gantt'
 *   host.renderTimeline = createInterfaceGanttRenderer(Gantt)
 */
export function createInterfaceGanttRenderer(
  GanttComponent: ComponentType<Record<string, unknown>>,
  options: InterfaceGanttOptions = {},
): (props: TimelineSlotProps) => ReactNode {
  return (props) => {
    const titleProp = props.schema.properties.find((p) => p.type === 'title')
    const dated = props.rows.filter((row) => {
      const val = row.values[props.dateProperty.id] as DateValue | undefined
      return Boolean(val?.start)
    })

    const accessors = {
      getId: (row: StoredRow) => row.id,
      getStart: (row: StoredRow) => {
        const v = row.values[props.dateProperty.id] as DateValue | undefined
        return v?.start ?? ''
      },
      getEnd: (row: StoredRow) => {
        const startVal = row.values[props.dateProperty.id] as DateValue | undefined
        const endVal = props.endDateProperty
          ? (row.values[props.endDateProperty.id] as DateValue | undefined)
          : undefined
        return endVal?.end ?? endVal?.start ?? startVal?.end ?? startVal?.start ?? ''
      },
      getLabel: (row: StoredRow) => String(row.values[titleProp?.id ?? ''] ?? '') || 'Untitled',
      getColor: (row: StoredRow) => resolveColorHex(props, row),
      getDependencies: (row: StoredRow) => {
        if (!props.dependencyProperty) return undefined
        const raw = row.values[props.dependencyProperty.id]
        return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : undefined
      },
    }

    const onItemChange = (event: { readonly id: string; readonly start: Date; readonly end: Date }) => {
      if (props.locked) return
      const startIso = toLocalIsoDate(event.start)
      const endIso = toLocalIsoDate(event.end)
      if (props.endDateProperty) {
        props.onUpdateRow(event.id, {
          [props.dateProperty.id]: { start: startIso },
          [props.endDateProperty.id]: { start: endIso },
        })
      } else {
        props.onUpdateRow(event.id, {
          [props.dateProperty.id]: endIso > startIso ? { start: startIso, end: endIso } : { start: startIso },
        })
      }
    }

    const onDependencyChange = props.dependencyProperty
      ? (event: { readonly fromId: string; readonly toId: string; readonly action: 'add' | 'remove' }) => {
          if (props.locked || !props.dependencyProperty) return
          const target = props.rows.find((r) => r.id === event.toId)
          if (!target) return
          const existing = Array.isArray(target.values[props.dependencyProperty.id])
            ? (target.values[props.dependencyProperty.id] as readonly string[])
            : []
          const next =
            event.action === 'add'
              ? existing.includes(event.fromId)
                ? existing
                : [...existing, event.fromId]
              : existing.filter((id) => id !== event.fromId)
          props.onUpdateRow(event.toId, { [props.dependencyProperty.id]: next })
        }
      : undefined

    const onCreate =
      !props.locked && props.onAddRow
        ? (event: { readonly start: Date; readonly end: Date }) => {
            const startIso = toLocalIsoDate(event.start)
            const endIso = toLocalIsoDate(event.end)
            if (props.endDateProperty) {
              props.onAddRow?.({
                [props.dateProperty.id]: { start: startIso },
                [props.endDateProperty.id]: { start: endIso },
              })
            } else {
              props.onAddRow?.({
                [props.dateProperty.id]: endIso > startIso ? { start: startIso, end: endIso } : { start: startIso },
              })
            }
          }
        : undefined

    return createElement(GanttComponent, {
      items: dated,
      accessors,
      viewRange: mapViewRange(props.view.options['zoom']),
      readOnly: props.locked,
      showDependencies: Boolean(props.dependencyProperty),
      showToolbar: options.showToolbar ?? true,
      showRail: options.showRail ?? true,
      ...(options.rowHeight !== undefined ? { rowHeight: options.rowHeight } : {}),
      ...(options.maxHeight !== undefined ? { maxHeight: options.maxHeight } : {}),
      onItemChange,
      ...(onDependencyChange ? { onDependencyChange } : {}),
      ...(onCreate ? { onCreate } : {}),
      onSelectItem: (id: string) => props.onOpen(id),
    })
  }
}
