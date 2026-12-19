import type { JsonValue } from '../editor/core/json'

/** Version of the stored database record. Bump it and add a step to `MIGRATIONS` in schema.ts. */
export const DATABASE_FORMAT = 2
/** Most properties one database may have. */
export const MAX_PROPERTIES = 500
/** Deepest AND/OR nesting a filter may have. */
export const MAX_FILTER_DEPTH = 3

export const COLORS = [
  'default',
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
] as const
export type Color = (typeof COLORS)[number]

export const PROPERTY_TYPES = [
  'title',
  'text',
  'number',
  'select',
  'multi_select',
  'status',
  'date',
  'checkbox',
  'url',
  'email',
  'phone',
  'files',
  'created_time',
  'last_edited_time',
  'person',
  'created_by',
  'last_edited_by',
  'unique_id',
  'formula',
  'relation',
  'rollup',
  'place',
  'button',
  'verification',
] as const
export type PropertyType = (typeof PROPERTY_TYPES)[number]

/** Verification metadata on a page/row: state, responsible owner, verification timestamp and optional expiry. */
export interface VerificationValue {
  readonly state: 'verified' | 'unverified'
  readonly owner?: PersonValue | null
  readonly verifiedAt?: string | null
  readonly expiresAt?: string | null
}

/** A person as a value: the id is stable, the name is what the row shows. */
export interface PersonValue {
  readonly id: string
  readonly name: string
  /** A face for the avatar. Absent or failing to load, the avatar falls back to the name's first letter. */
  readonly avatarUrl?: string
}

/** The one local author this app writes as, the same identity comments use. */
export const LOCAL_AUTHOR = 'You'

export interface SelectOption {
  readonly id: string
  readonly name: string
  readonly color: Color
}

export type NumberFormat =
  | 'number'
  | 'number_with_commas'
  | 'percent'
  | 'dollar'
  | 'euro'
  | 'pound'
  | 'yen'
  | 'rupee'
  | 'cad'
  | 'aud'
  | 'chf'
  | 'cny'
export type NumberShowAs = 'number' | 'bar' | 'ring'
export type DateFormatOption = 'iso' | 'us' | 'eu' | 'relative'
export type DateReminderOption = 'none' | 'on_day' | '1_day_before' | '1_week_before'
export type StatusShowAs = 'select' | 'checkbox'

export interface StatusGroup {
  readonly id: string
  readonly name: string
  readonly color: Color
  readonly optionIds: readonly string[]
}

/** Configuration per property type. Types without settings use an empty object. */
export interface PropertyConfigs {
  title: Record<string, never>
  text: Record<string, never>
  number: {
    readonly format: NumberFormat
    readonly showAs: NumberShowAs
    readonly divideBy: number
    readonly color?: Color
    readonly showNumber?: boolean
  }
  select: { readonly options: readonly SelectOption[] }
  multi_select: { readonly options: readonly SelectOption[] }
  status: {
    readonly options: readonly SelectOption[]
    readonly groups: readonly StatusGroup[]
    readonly showAs?: StatusShowAs
  }
  date: {
    readonly includeTime: boolean
    readonly dateFormat?: DateFormatOption
    readonly timeZone?: string
    readonly reminder?: DateReminderOption
  }
  checkbox: Record<string, never>
  url: Record<string, never>
  email: Record<string, never>
  phone: Record<string, never>
  place: Record<string, never>
  files: Record<string, never>
  created_time: Record<string, never>
  last_edited_time: Record<string, never>
  /** The people this property can name. The app has one local author, so the list is kept on the property. */
  person: { readonly people: readonly PersonValue[] }
  created_by: Record<string, never>
  last_edited_by: Record<string, never>
  unique_id: { readonly prefix: string }
  formula: { readonly expression: string; readonly resultType?: FormulaResultType }
  relation: {
    /** The database the related rows live in (this database for a self relation). */
    readonly targetDatabaseId: string
    /** Id of the matching property in the target database that shows the other side, or null for a one-way relation. */
    readonly reverseId: string | null
    /** At most one related row. */
    readonly limitOne: boolean
  }
  rollup: {
    /** The relation property of this database to read through. */
    readonly relation: string
    /** The property of the related database to summarize. */
    readonly property: string
    readonly calculation: RollupCalculation
  }
  button: {
    /** Button text; defaults to the property name. */
    readonly label?: string
    /** Ask for confirmation with this message before running. */
    readonly confirm?: string
    /** What the button does when clicked. */
    readonly action: readonly ActionStep[]
  }
  verification: Record<string, never>
}

export type FormulaResultType = 'text' | 'number' | 'checkbox' | 'date'
export const FORMULA_RESULT_TYPES: readonly FormulaResultType[] = ['text', 'number', 'checkbox', 'date']
/** Rollups use the calculations of the query engine plus `show_original` (the related values themselves). */
export type RollupCalculation = Calculation | 'show_original'

/** A date value: an ISO date (`2026-12-04`) or date-time (`2026-12-04T09:30`), optionally a range. */
export interface DateValue {
  readonly start: string
  readonly end?: string
  readonly timeZone?: string
  /** Minutes before `start`. Stored only: delivering reminders is the host's job. */
  readonly reminder?: number
}

/** A file in a files property: either a stored blob of the page store, or an external link. */
export interface FileValue {
  readonly name: string
  readonly blobId?: string
  readonly url?: string
  /** Media type, when known: it decides whether the cell shows a thumbnail or a chip. */
  readonly type?: string
}

/** A place: a name, and optionally an address and coordinates (filled by the host's lookup function). */
export interface PlaceValue {
  readonly name: string
  readonly address?: string
  readonly lat?: number
  readonly lng?: number
}

/** Values per property type, as stored. Computed types (created/last edited time) are never stored. */
export interface PropertyValues {
  title: string
  text: string
  number: number | null
  select: string | null
  multi_select: readonly string[]
  status: string | null
  date: DateValue | null
  checkbox: boolean
  url: string
  email: string
  phone: string
  files: readonly FileValue[]
  created_time: never
  last_edited_time: never
  person: readonly PersonValue[]
  created_by: never
  last_edited_by: never
  unique_id: number
  formula: never
  relation: readonly string[]
  rollup: never
  place: PlaceValue
  button: null
  verification: VerificationValue | null
}

export type PropertyOf<T extends PropertyType = PropertyType> = {
  [K in T]: {
    readonly id: string
    readonly name: string
    readonly type: K
    readonly config: PropertyConfigs[K]
  }
}[T]
export type Property = PropertyOf

export type PropertyValue = PropertyValues[Exclude<
  PropertyType,
  'created_time' | 'last_edited_time' | 'created_by' | 'last_edited_by' | 'formula' | 'rollup'
>]

// ---- Views ----------------------------------------------------------------------------------------

export const VIEW_LAYOUTS = [
  'table',
  'list',
  'board',
  'gallery',
  'calendar',
  'timeline',
  'chart',
  'map',
  'form',
  'dashboard',
  'feed',
] as const
export type ViewLayout = (typeof VIEW_LAYOUTS)[number]

export interface FilterCondition {
  readonly property: string
  readonly op: string
  readonly value?: JsonValue
}
export type FilterGroup = { readonly and: readonly FilterNode[] } | { readonly or: readonly FilterNode[] }
export type FilterNode = FilterCondition | FilterGroup

/**
 * A local action a button property or an automation runs. Steps are JSON so they can live in a property
 * config or the schema. `external` steps call a hook the host fills. Text values may carry
 * `{{ Property name }}` variables, filled from the row the action started from.
 */
export type ActionStep =
  | { readonly do: 'editThisRow'; readonly values: Readonly<Record<string, unknown>> }
  | { readonly do: 'addRowTo'; readonly database: string; readonly values: Readonly<Record<string, unknown>> }
  | {
      readonly do: 'editRowsIn'
      readonly database: string
      readonly filter?: FilterNode
      readonly values: Readonly<Record<string, unknown>>
    }
  | { readonly do: 'openThisPage' }
  | { readonly do: 'openUrl'; readonly url: string }
  | { readonly do: 'external'; readonly name: string; readonly payload?: JsonValue }

/** What starts an automation. A recurring trigger is run by the host's scheduler calling the engine. */
export type AutomationTrigger =
  | { readonly type: 'rowAdded' }
  | { readonly type: 'propertyEdited'; readonly property: string; readonly value?: JsonValue }
  | { readonly type: 'recurring'; readonly every: 'day' | 'week' | 'month' | 'year' }

export interface Automation {
  readonly id: string
  readonly name: string
  readonly trigger: AutomationTrigger
  readonly action: readonly ActionStep[]
  readonly enabled: boolean
}

export const REPEAT_INTERVALS = ['day', 'week', 'month', 'year'] as const
export type RepeatInterval = (typeof REPEAT_INTERVALS)[number]

/**
 * A database template: default values for new rows, plus a page body stored in the page store under the
 * template id (a row is a page, and so is a template). A repeating template is instantiated by the host's
 * scheduler; `lastRunAt` marks the last instantiation.
 */
export interface DatabaseTemplate {
  readonly id: string
  readonly name: string
  readonly icon?: string | null
  readonly isDefault?: boolean
  readonly values: Readonly<Record<string, unknown>>
  readonly repeat: RepeatInterval | null
  readonly lastRunAt?: number
}

export interface SortRule {
  readonly property: string
  readonly direction: 'asc' | 'desc'
}

export interface GroupRule {
  readonly property: string
  /** For dates: group by day, week, month, year or relative buckets. */
  readonly by?: 'day' | 'week' | 'month' | 'year' | 'relative'
  /** For status: group by individual option or by status group (To-do / In progress / Complete). */
  readonly statusBy?: 'option' | 'group'
  readonly hideEmpty: boolean
  /** Manual group order (option ids or group keys). Groups not listed follow in natural order. */
  readonly order: readonly string[]
  readonly hidden: readonly string[]
}

export const CALCULATIONS = [
  'none',
  'count',
  'count_values',
  'count_unique',
  'count_empty',
  'count_not_empty',
  'percent_empty',
  'percent_not_empty',
  'sum',
  'average',
  'median',
  'min',
  'max',
  'range',
  'earliest',
  'latest',
  'date_range',
  'checked',
  'unchecked',
  'percent_checked',
  'percent_unchecked',
] as const
export type Calculation = (typeof CALCULATIONS)[number]

export type OpenPagesIn = 'side' | 'center' | 'full'

export type RowDensity = 'compact' | 'default' | 'comfortable'

export interface ViewColumn {
  readonly property: string
  readonly visible: boolean
  readonly width?: number
  readonly wrap?: boolean
}

export interface ConditionalColor {
  readonly id: string
  readonly color: Color
  readonly textColor?: Color
  readonly filter: FilterNode
  /** Color the whole row or only the matching property's cell. */
  readonly target: 'row' | { readonly property: string }
}

export interface View {
  readonly id: string
  readonly name: string
  readonly layout: ViewLayout
  readonly filter: FilterNode | null
  readonly sorts: readonly SortRule[]
  readonly group: GroupRule | null
  readonly subGroup: GroupRule | null
  /** Display order and visibility of properties. Properties missing here are visible, after the listed ones. */
  readonly columns: readonly ViewColumn[]
  readonly calculations: Readonly<Record<string, Calculation>>
  readonly colors: readonly ConditionalColor[]
  readonly openPagesIn: OpenPagesIn
  readonly wrapCells: boolean
  readonly rowDensity?: RowDensity
  readonly frozenColumns: number
  readonly showVerticalLines: boolean
  /** Per-layout options (card size, calendar date property, timeline range, chart type, ...). */
  readonly options: Readonly<Record<string, JsonValue>>
}

export interface PageLayoutTab {
  readonly id: string
  readonly label: string
  readonly kind: 'content' | 'linked_view'
  readonly databaseId?: string
  readonly viewId?: string
  readonly relationProperty?: string
}

export interface PageLayoutConfig {
  readonly pinnedProperties?: readonly string[]
  readonly tabs?: readonly PageLayoutTab[]
}

/** What a stored database holds apart from its rows. */
export interface DatabaseSchema {
  readonly title: string
  readonly description?: string
  readonly icon?: string
  readonly showTitle?: boolean
  readonly pageLayout?: PageLayoutConfig
  /** Stable id of the data source behind this database. One per database in this version. */
  readonly dataSourceId: string
  readonly properties: readonly Property[]
  readonly views: readonly View[]
  readonly automations: readonly Automation[]
  readonly templates: readonly DatabaseTemplate[]
  readonly locked: boolean
}

export interface StoredDatabase {
  readonly id: string
  readonly schema: DatabaseSchema
  readonly format: number
  /** Starts at 1 and grows by 1 on every successful write. */
  readonly revision: number
  readonly createdAt: number
  readonly updatedAt: number
}

export type DatabaseSummary = Pick<StoredDatabase, 'id' | 'revision' | 'updatedAt'>

/** A row is a page: `id` is the page id. Page content lives in the page store under the same id. */
export interface StoredRow {
  readonly id: string
  readonly databaseId: string
  /** A short glyph or emoji the row shows before its title, in the table and on its card. */
  readonly icon?: string | null
  /** Safe cover image URL for cards, peek header, and feed entries. */
  readonly cover?: string | null
  /** Stored values by property id. Missing means empty. */
  readonly values: Readonly<Record<string, PropertyValue>>
  /** Author who created the row (defaults to host actor or LOCAL_AUTHOR when omitted). */
  readonly createdBy?: PersonValue | null
  /** Author who last edited the row. */
  readonly lastEditedBy?: PersonValue | null
  /** Emoji reactions mapped to actor ids/names who toggled each reaction. */
  readonly reactions?: Readonly<Record<string, readonly string[]>>
  readonly revision: number
  /** Position in creation order within the database. Assigned on first write and never changed. */
  readonly seq: number
  /**
   * Manual position in the data source, set by dragging a row. Smaller comes first; rows without a rank
   * follow creation order. Fractional so a move rewrites one row instead of the whole table.
   */
  readonly rank?: number
  readonly createdAt: number
  readonly updatedAt: number
  /**
   * When the row was moved to the database's trash (ms since epoch), or absent/null while it is live. A trashed
   * row keeps its values and its page body, so restoring it loses nothing; only delete-forever drops it.
   */
  readonly trashedAt?: number | null
}

export interface RowWrite {
  readonly id: string
  readonly values: Readonly<Record<string, PropertyValue>>
  /** The row's icon; omit to keep the stored one, null to clear it. */
  readonly icon?: string | null
  /** The row's cover image URL; omit to keep the stored one, null to clear it. */
  readonly cover?: string | null
  /** Author metadata; omit to keep stored. */
  readonly createdBy?: PersonValue | null
  readonly lastEditedBy?: PersonValue | null
  /** Reactions map; omit to keep stored. */
  readonly reactions?: Readonly<Record<string, readonly string[]>> | null
  /** Manual position; omit to keep the row's stored rank, null to clear it. */
  readonly rank?: number | null
  /** Optimistic concurrency, as for pages: a number, `null` (must not exist), or omitted (unconditional). */
  readonly expectedRevision?: number | null
  /** Omit to keep the stored trash state, a timestamp to trash it, null to restore it. */
  readonly trashedAt?: number | null
}

export interface DatabaseChange {
  readonly databaseId: string
  /** The row id, or null when the database record itself changed. */
  readonly rowId: string | null
  readonly revision: number | null
}
