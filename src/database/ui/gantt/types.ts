/**
 * Shared type contracts for the pure timeline/Gantt engine: accessors, geometry, and dependency shifts.
 * Zero React, zero external dependencies.
 */

/** Supported timeline magnification presets. */
export type GanttViewRange = 'fit' | 'day' | 'week' | 'month' | 'quarter' | 'year'

/** Cell unit for a view — one grid column. */
export type GanttCellUnit = 'hour' | 'day' | 'week' | 'month'

/** Absolute time value accepted by accessors and geometry helpers. */
export type GanttTimeValue = Date | number | string

/**
 * Generic field accessors that decouple the Gantt engine from any domain schema.
 */
export interface GanttFieldAccessors<T> {
  readonly getId: (item: T) => string
  readonly getStart: (item: T) => GanttTimeValue
  readonly getEnd: (item: T) => GanttTimeValue
  readonly getLabel?: (item: T) => string | undefined
  readonly getColor?: (item: T) => string | undefined
  readonly getDependencies?: (item: T) => readonly string[] | undefined
}

/** Pixel layout of a single bar on the timeline. */
export interface GanttBarLayout {
  readonly left: number
  readonly width: number
  readonly startMs: number
  readonly endMs: number
}

/** One column (hour, day, week, or month chunk) in the header / grid. */
export interface GanttColumn {
  readonly start: Date
  readonly end: Date
  readonly label: string
  readonly subLabel?: string
  readonly parentLabel?: string
  readonly isToday: boolean
  readonly isWeekend?: boolean
}

/** Active drag / resize gesture kind. */
export type GanttDragType = 'move' | 'resize-start' | 'resize-end'

/** Snapshot of an in-progress pointer drag session. */
export interface GanttDragSession {
  readonly itemId: string
  readonly type: GanttDragType
  readonly startClientX: number
  readonly startScrollLeft: number
  readonly startLeft: number
  readonly startWidth: number
  readonly originalDurationMs: number
  readonly originalDurationCells: number
  readonly left: number
  readonly width: number
}

/** Side of a bar used for dependency connection dots. */
export type GanttDependencySide = 'start' | 'end'

/** In-progress dependency-link gesture (drag between hover dots). */
export interface GanttDependencyLinkSession {
  readonly sourceId: string
  readonly side: GanttDependencySide
  readonly x: number
  readonly y: number
}

/** Payload emitted when a bar move/resize commits. */
export interface GanttItemChangeEvent<T = unknown> {
  readonly id: string
  readonly item: T
  readonly start: Date
  readonly end: Date
  readonly type: GanttDragType
}

/** Payload emitted when a dependency edge is created or removed. */
export interface GanttDependencyChangeEvent {
  readonly fromId: string
  readonly toId: string
  readonly action: 'add' | 'remove'
}

/** Payload emitted when the create strip commits a new range. */
export interface GanttCreateEvent {
  readonly start: Date
  readonly end: Date
}

/** Directed dependency edge for the SVG layer. */
export interface GanttDependencyEdge {
  readonly fromId: string
  readonly toId: string
  readonly conflict?: boolean
}

/** Dependency auto-shift strategy when a predecessor bar moves. */
export type DependencyShiftMode = 'none' | 'shift_overlap' | 'maintain_gap'

/** Minimal row span record used by dependency auto-shifting. */
export interface ShiftRowSpan {
  readonly id: string
  readonly startMs: number
  readonly endMs: number
  /** Predecessor ids that this row depends on. */
  readonly dependsOn: readonly string[]
}

/** One cascaded date shift produced for a dependent row. */
export interface ShiftResult {
  readonly id: string
  readonly startMs: number
  readonly endMs: number
}

/** Options controlling dependency auto-shifting. */
export interface ShiftDependentOptions {
  readonly mode: DependencyShiftMode
  readonly avoidWeekends?: boolean
}

/** Default row height in pixels. */
export const GANTT_ROW_HEIGHT = 40

/** Extra rows mounted beyond the visible vertical viewport. */
export const GANTT_ROW_OVERSCAN = 8
