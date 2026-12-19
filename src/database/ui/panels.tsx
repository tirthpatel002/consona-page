import { useRef, useState } from 'react'
import { OptionColorChip } from './optionColor'
import { calculationsFor, filterOps, groupRows } from '../query'
import { DATE_FORMATS, DATE_REMINDERS, isSafeImageUrl, NUMBER_FORMATS, propertyType } from '../properties'
import type { DatabaseStep } from '../engine'
import { exportCsv, mapCsvRowsToSchema } from '../csv'
import { evaluateFormula, inferFormulaResultType, toText } from '../formula/eval'
import {
  CALCULATIONS,
  COLORS,
  MAX_FILTER_DEPTH,
  PROPERTY_TYPES,
  REPEAT_INTERVALS,
  type ActionStep,
  type Color,
  type DatabaseSchema,
  type DateFormatOption,
  type DateReminderOption,
  type FormulaResultType,
  type NumberFormat,
  type NumberShowAs,
  type PersonValue,
  type StoredRow,
  type FilterCondition,
  type FilterNode,
  type Property,
  type PropertyType,
  type RepeatInterval,
  type RowDensity,
  type SelectOption,
  type SortRule,
  type StatusShowAs,
  type View,
} from '../types'
import { ActionStepsEditor } from './automations'
import {
  OP_LABELS,
  asFilterGroup,
  cardPropertyChoices,
  columnsFor,
  groupChildren,
  groupJoinsWithAnd,
  isConditionNode,
  moveColumn,
  opNeedsValue,
  setColumnVisible,
  toggleCardProperty,
} from './model'
import { Select } from './select'
import { DateInput } from './dateInput'

export interface PanelProps {
  readonly schema: DatabaseSchema
  readonly view: View
  /** Locked databases refuse schema and view edits. */
  readonly locked: boolean
  readonly edit: (steps: readonly DatabaseStep[]) => void
}

const typeLabel = (t: PropertyType) => propertyType(t).label

// ---- conditions (shared by filters and color rules) ------------------------------------------------------------

function defaultValue(property: Property): FilterCondition['value'] {
  switch (property.type) {
    case 'number':
    case 'unique_id':
      return 0
    case 'checkbox':
      return true
    case 'select':
    case 'multi_select':
    case 'status':
      return property.config.options[0]?.id ?? ''
    case 'date':
    case 'created_time':
    case 'last_edited_time':
      return new Date().toISOString().slice(0, 10)
    case 'verification':
      return 'verified'
    default:
      return ''
  }
}

export function newCondition(property: Property): FilterCondition {
  const op = filterOps(property.type)[0] ?? 'equals'
  return opNeedsValue(op) ? { property: property.id, op, value: defaultValue(property) } : { property: property.id, op }
}

function ValueInput({
  property,
  condition,
  onChange,
}: {
  readonly property: Property
  readonly condition: FilterCondition
  readonly onChange: (value: FilterCondition['value']) => void
}) {
  const value = condition.value
  if (condition.op === 'in_group' || condition.op === 'not_in_group') {
    const groups = property.type === 'status' ? property.config.groups : []
    return (
      <Select
        aria-label="Group"
        value={String(value ?? '')}
        onChange={(e) => {
          onChange(e.currentTarget.value)
        }}
      >
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </Select>
    )
  }
  switch (property.type) {
    case 'select':
    case 'multi_select':
    case 'status':
      return (
        <Select
          aria-label="Value"
          value={String(value ?? '')}
          onChange={(e) => {
            onChange(e.currentTarget.value)
          }}
        >
          {property.config.options.map((o: SelectOption) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      )
    case 'checkbox':
      return (
        <Select
          aria-label="Value"
          value={value === false ? 'false' : 'true'}
          onChange={(e) => {
            onChange(e.currentTarget.value === 'true')
          }}
        >
          <option value="true">Checked</option>
          <option value="false">Unchecked</option>
        </Select>
      )
    case 'verification':
      return (
        <Select
          aria-label="Value"
          value={value === 'unverified' ? 'unverified' : 'verified'}
          onChange={(e) => {
            onChange(e.currentTarget.value)
          }}
        >
          <option value="verified">Verified</option>
          <option value="unverified">Unverified</option>
        </Select>
      )
    case 'number':
    case 'unique_id':
      return (
        <input
          aria-label="Value"
          type="number"
          value={typeof value === 'number' ? value : ''}
          onChange={(e) => {
            onChange(e.currentTarget.value === '' ? 0 : Number(e.currentTarget.value))
          }}
        />
      )
    case 'date':
    case 'created_time':
    case 'last_edited_time':
      return (
        <DateInput
          aria-label="Value"
          value={typeof value === 'string' ? value.slice(0, 10) : ''}
          onChange={(v) => {
            if (v) onChange(v)
          }}
        />
      )
    default:
      return (
        <input
          aria-label="Value"
          type="text"
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => {
            onChange(e.currentTarget.value)
          }}
        />
      )
  }
}

function ConditionRow({
  schema,
  condition,
  onChange,
  onRemove,
  removeLabel = 'Remove condition',
}: {
  readonly schema: DatabaseSchema
  readonly condition: FilterCondition
  readonly onChange: (next: FilterCondition) => void
  readonly onRemove: () => void
  readonly removeLabel?: string
}) {
  const property = schema.properties.find((p) => p.id === condition.property)
  if (!property) return null
  return (
    <div className="page-db__condition">
      <Select
        aria-label="Property"
        value={condition.property}
        onChange={(e) => {
          const next = schema.properties.find((p) => p.id === e.currentTarget.value)
          if (next) onChange(newCondition(next))
        }}
      >
        {schema.properties.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Operator"
        value={condition.op}
        onChange={(e) => {
          const op = e.currentTarget.value
          onChange(
            opNeedsValue(op)
              ? { property: condition.property, op, value: condition.value ?? defaultValue(property) }
              : { property: condition.property, op },
          )
        }}
      >
        {filterOps(property.type).map((op) => (
          <option key={op} value={op}>
            {OP_LABELS[op] ?? op}
          </option>
        ))}
      </Select>
      {opNeedsValue(condition.op) ? (
        <ValueInput
          property={property}
          condition={condition}
          onChange={(value) => {
            onChange({ ...condition, value })
          }}
        />
      ) : null}
      <button type="button" className="page-db__icon-btn" aria-label={removeLabel} onClick={onRemove}>
        ×
      </button>
    </div>
  )
}

/** A flat list of conditions: what a color rule holds, and what a view filter falls back to. */
export function ConditionList({
  schema,
  conditions,
  onChange,
  addLabel,
}: {
  readonly schema: DatabaseSchema
  readonly conditions: readonly FilterCondition[]
  readonly onChange: (next: FilterCondition[]) => void
  readonly addLabel: string
}) {
  const set = (i: number, next: FilterCondition) => {
    onChange(conditions.map((c, j) => (j === i ? next : c)))
  }
  return (
    <div className="page-db__conditions">
      {conditions.length === 0 && addLabel ? (
        <p className="page-db__muted">Nothing here yet. Pick a property, then say what it should be.</p>
      ) : null}
      {conditions.map((c, i) => (
        <ConditionRow
          key={i}
          schema={schema}
          condition={c}
          onChange={(next) => {
            set(i, next)
          }}
          onRemove={() => {
            onChange(conditions.filter((_, j) => j !== i))
          }}
        />
      ))}
      <button
        type="button"
        className="page-db__link-btn"
        onClick={() => {
          const first = schema.properties[0]
          if (first) onChange([...conditions, newCondition(first)])
        }}
      >
        + {addLabel}
      </button>
    </div>
  )
}

/** One group of a filter tree: its And/Or switch, its conditions and any nested groups. */
function FilterGroupEditor({
  schema,
  node,
  depth,
  onChange,
  onRemove,
  root = false,
}: {
  readonly schema: DatabaseSchema
  readonly node: FilterNode
  readonly depth: number
  readonly onChange: (next: FilterNode) => void
  readonly onRemove?: () => void
  readonly root?: boolean
}) {
  const children = groupChildren(node)
  const joinsAnd = groupJoinsWithAnd(node)
  const setChildren = (next: readonly FilterNode[]) => {
    onChange(joinsAnd ? { and: next } : { or: next })
  }
  const first = schema.properties[0]
  const canNest = depth < MAX_FILTER_DEPTH
  return (
    <div className={`page-db__filter-group${root ? ' is-root' : ''}`}>
      <div className="page-db__filter-group-head">
        <Select
          aria-label={root ? 'Match filters' : 'Match group'}
          value={joinsAnd ? 'and' : 'or'}
          onChange={(e) => {
            const and = e.currentTarget.value === 'and'
            onChange(and ? { and: children } : { or: children })
          }}
        >
          <option value="and">{root ? 'All' : 'And'}</option>
          <option value="or">{root ? 'Any' : 'Or'}</option>
        </Select>
        <span className="page-db__muted">
          {joinsAnd
            ? root
              ? 'Rows must match every filter'
              : 'Must match every filter here'
            : root
              ? 'Rows can match any filter'
              : 'May match any filter here'}
        </span>
        {onRemove ? (
          <button type="button" className="page-db__icon-btn" aria-label="Remove filter group" onClick={onRemove}>
            ×
          </button>
        ) : null}
      </div>
      {children.length === 0 ? (
        <p className="page-db__muted">Nothing here yet. Add a filter or a group of filters.</p>
      ) : null}
      {children.map((child, i) =>
        isConditionNode(child) ? (
          <ConditionRow
            key={`c${String(i)}`}
            schema={schema}
            condition={child}
            onChange={(next) => {
              setChildren(children.map((c, j) => (j === i ? next : c)))
            }}
            onRemove={() => {
              setChildren(children.filter((_, j) => j !== i))
            }}
          />
        ) : (
          <FilterGroupEditor
            key={`g${String(i)}`}
            schema={schema}
            node={child}
            depth={depth + 1}
            onChange={(next) => {
              setChildren(children.map((c, j) => (j === i ? next : c)))
            }}
            onRemove={() => {
              setChildren(children.filter((_, j) => j !== i))
            }}
          />
        ),
      )}
      <div className="page-db__filter-add">
        {first ? (
          <button
            type="button"
            className="page-db__link-btn"
            onClick={() => {
              setChildren([...children, newCondition(first)])
            }}
          >
            + Add filter
          </button>
        ) : null}
        {canNest ? (
          <button
            type="button"
            className="page-db__link-btn"
            onClick={() => {
              setChildren([...children, { and: first ? [newCondition(first)] : [] }])
            }}
          >
            + Add filter group
          </button>
        ) : null}
      </div>
    </div>
  )
}

/** The view filter as a tree: nested And/Or groups, three levels deep. */
export function FilterEditor({
  schema,
  filter,
  onChange,
}: {
  readonly schema: DatabaseSchema
  readonly filter: FilterNode | null
  readonly onChange: (next: FilterNode | null) => void
}) {
  return (
    <div className="page-db__filter-tree">
      <FilterGroupEditor schema={schema} node={asFilterGroup(filter)} depth={1} root onChange={onChange} />
    </div>
  )
}

// ---- sort -----------------------------------------------------------------------------------------------------

export function SortPanel({
  schema,
  sorts,
  onChange,
}: {
  readonly schema: DatabaseSchema
  readonly sorts: readonly SortRule[]
  readonly onChange: (next: SortRule[]) => void
}) {
  return (
    <div className="page-db__conditions">
      {sorts.map((s, i) => (
        <div key={i} className="page-db__condition">
          <Select
            aria-label="Sort property"
            value={s.property}
            onChange={(e) => {
              onChange(sorts.map((x, j) => (j === i ? { ...x, property: e.currentTarget.value } : x)))
            }}
          >
            {schema.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Sort direction"
            value={s.direction}
            onChange={(e) => {
              onChange(
                sorts.map((x, j) => (j === i ? { ...x, direction: e.currentTarget.value as 'asc' | 'desc' } : x)),
              )
            }}
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </Select>
          <button
            type="button"
            className="page-db__icon-btn"
            aria-label="Move sort up"
            disabled={i === 0}
            onClick={() => {
              const next = [...sorts]
              const [m] = next.splice(i, 1)
              if (m) next.splice(i - 1, 0, m)
              onChange(next)
            }}
          >
            ↑
          </button>
          <button
            type="button"
            className="page-db__icon-btn"
            aria-label="Remove sort"
            onClick={() => {
              onChange(sorts.filter((_, j) => j !== i))
            }}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className="page-db__link-btn"
        onClick={() => {
          const used = new Set(sorts.map((s) => s.property))
          const next = schema.properties.find((p) => !used.has(p.id)) ?? schema.properties[0]
          if (next) onChange([...sorts, { property: next.id, direction: 'asc' }])
        }}
      >
        + Add sort
      </button>
    </div>
  )
}

// ---- group ----------------------------------------------------------------------------------------------------

export function GroupPanel({
  schema,
  view,
  locked,
  edit,
  rows = [],
}: PanelProps & { readonly rows?: readonly StoredRow[] }) {
  const rule = view.group
  const groupable = schema.properties.filter((p) => p.type !== 'files' && p.type !== 'button')
  const groupedProp = rule ? schema.properties.find((p) => p.id === rule.property) : undefined
  const isDateLike =
    groupedProp?.type === 'date' || groupedProp?.type === 'created_time' || groupedProp?.type === 'last_edited_time'
  const allGroups = rule ? groupRows(schema, rows, { ...rule, hideEmpty: false, hidden: [] }) : []

  const moveGroupOrder = (key: string, delta: -1 | 1) => {
    if (!rule) return
    const keys = allGroups.map((g) => g.key)
    const idx = keys.indexOf(key)
    const to = idx + delta
    if (idx < 0 || to < 0 || to >= keys.length) return
    const next = [...keys]
    const [moved] = next.splice(idx, 1)
    if (moved !== undefined) next.splice(to, 0, moved)
    edit([{ op: 'updateView', id: view.id, changes: { group: { ...rule, order: next } } }])
  }

  const toggleGroupHidden = (key: string) => {
    if (!rule) return
    const hidden = rule.hidden.includes(key) ? rule.hidden.filter((k) => k !== key) : [...rule.hidden, key]
    edit([{ op: 'updateView', id: view.id, changes: { group: { ...rule, hidden } } }])
  }

  return (
    <div className="page-db__conditions">
      <label className="page-db__field">
        <span>Group by</span>
        <Select
          aria-label="Group by"
          disabled={locked}
          value={rule?.property ?? ''}
          onChange={(e) => {
            const property = e.currentTarget.value
            edit([
              {
                op: 'updateView',
                id: view.id,
                changes: {
                  group: property ? { property, hideEmpty: rule?.hideEmpty ?? false, order: [], hidden: [] } : null,
                },
              },
            ])
          }}
        >
          <option value="">None</option>
          {groupable.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </label>
      {rule && groupedProp?.type === 'status' ? (
        <label className="page-db__field">
          <span>Status by</span>
          <Select
            aria-label="Group status by"
            disabled={locked}
            value={rule.statusBy ?? 'option'}
            onChange={(e) => {
              edit([
                {
                  op: 'updateView',
                  id: view.id,
                  changes: {
                    group: { ...rule, statusBy: e.currentTarget.value as 'option' | 'group', order: [], hidden: [] },
                  },
                },
              ])
            }}
          >
            <option value="option">Option</option>
            <option value="group">Status group</option>
          </Select>
        </label>
      ) : null}
      {rule ? (
        <label className="page-db__field">
          <span>Hide empty groups</span>
          <input
            type="checkbox"
            disabled={locked}
            checked={rule.hideEmpty}
            onChange={(e) => {
              edit([
                { op: 'updateView', id: view.id, changes: { group: { ...rule, hideEmpty: e.currentTarget.checked } } },
              ])
            }}
          />
        </label>
      ) : null}
      {rule ? (
        <label className="page-db__field">
          <span>Sub-group by</span>
          <Select
            aria-label="Sub-group by"
            disabled={locked}
            value={view.subGroup?.property ?? ''}
            onChange={(e) => {
              const property = e.currentTarget.value
              edit([
                {
                  op: 'updateView',
                  id: view.id,
                  changes: {
                    subGroup: property ? { property, hideEmpty: false, order: [], hidden: [] } : null,
                  },
                },
              ])
            }}
          >
            <option value="">None</option>
            {groupable
              .filter((p) => p.id !== rule.property)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </label>
      ) : null}
      {rule && isDateLike ? (
        <label className="page-db__field">
          <span>Date by</span>
          <Select
            aria-label="Group dates by"
            disabled={locked}
            value={rule.by ?? 'month'}
            onChange={(e) => {
              edit([
                {
                  op: 'updateView',
                  id: view.id,
                  changes: {
                    group: {
                      ...rule,
                      by: e.currentTarget.value as 'day' | 'week' | 'month' | 'year' | 'relative',
                      order: [],
                      hidden: [],
                    },
                  },
                },
              ])
            }}
          >
            <option value="relative">Relative</option>
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </Select>
        </label>
      ) : null}
      {rule && allGroups.length > 0 ? (
        <div className="page-db__group-manage">
          <div className="page-db__section">Groups</div>
          {allGroups.map((g, idx) => {
            const isHidden = rule.hidden.includes(g.key)
            return (
              <div key={g.key || '__empty__'} className="page-db__group-manage-row">
                <span className={`page-db__group-manage-name${isHidden ? ' page-db__muted' : ''}`}>
                  {g.label || 'No value'} <small>({g.rows.length})</small>
                </span>
                <button
                  type="button"
                  className="page-db__icon-btn"
                  aria-label={`Move group ${g.label || 'No value'} up`}
                  disabled={locked || idx === 0}
                  onClick={() => moveGroupOrder(g.key, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="page-db__icon-btn"
                  aria-label={`Move group ${g.label || 'No value'} down`}
                  disabled={locked || idx === allGroups.length - 1}
                  onClick={() => moveGroupOrder(g.key, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="page-db__btn"
                  aria-label={`${isHidden ? 'Show' : 'Hide'} group ${g.label || 'No value'}`}
                  disabled={locked}
                  onClick={() => toggleGroupHidden(g.key)}
                >
                  {isHidden ? 'Show' : 'Hide'}
                </button>
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

// ---- properties -----------------------------------------------------------------------------------------------

const newReverseId = (): string => `rv${Math.random().toString(36).slice(2, 10)}`

export interface LinkTargets {
  readonly databases: readonly {
    readonly id: string
    readonly title: string
    readonly properties: readonly { readonly id: string; readonly name: string }[]
  }[]
}
const ROLLUP_CALCS = ['show_original', ...CALCULATIONS] as const

const FORMULA_SNIPPETS = [
  'if(',
  'sum(',
  'round(',
  'map(',
  'filter(',
  'dateBetween(',
  'formatDate(',
  'style(',
  'link(',
  'concat(',
  'empty(',
] as const

function highlightFormulaTokens(source: string): { kind: string; text: string }[] {
  const tokens: { kind: string; text: string }[] = []
  const re =
    /("(?:\\.|[^"])*"|\b\d+(?:\.\d+)?\b|\b(?:if|ifs|let|lets|and|or|not|true|false|prop|current|index|map|filter|sum|mean|median|round|style|link|concat|formatDate|dateBetween|dateAdd|now|today|empty)\b|[+\-*/%^=!<>&|?:()[\],.]+)/g
  let last = 0
  for (const m of source.matchAll(re)) {
    const idx = m.index ?? 0
    if (idx > last) tokens.push({ kind: 'plain', text: source.slice(last, idx) })
    const text = m[0]
    let kind = 'op'
    if (text.startsWith('"')) kind = 'str'
    else if (/^\d/.test(text)) kind = 'num'
    else if (/^[A-Za-z]/.test(text)) kind = text === 'prop' ? 'prop' : 'fn'
    tokens.push({ kind, text })
    last = idx + text.length
  }
  if (last < source.length) tokens.push({ kind: 'plain', text: source.slice(last) })
  return tokens
}

function FormulaConfigEditor({
  property,
  schema,
  sampleRow,
  locked,
  onSave,
}: {
  readonly property: Extract<Property, { type: 'formula' }>
  readonly schema: DatabaseSchema
  readonly sampleRow?: StoredRow
  readonly locked: boolean
  readonly onSave: (config: { expression: string; resultType?: FormulaResultType }) => void
}) {
  const [draft, setDraft] = useState(property.config.expression)
  const [resultType, setResultType] = useState<string>(property.config.resultType ?? 'auto')
  const [evalNow] = useState(() => Date.now())
  const areaRef = useRef<HTMLTextAreaElement | null>(null)

  const preview = (() => {
    if (!draft.trim()) return { ok: true as const, text: '', inferred: 'text' as FormulaResultType }
    const res = evaluateFormula(draft, {
      now: evalNow,
      prop: (name) => {
        const target = schema.properties.find((p) => p.name === name)
        if (!target) throw new Error(`No property named "${name}".`)
        if (!sampleRow) return ''
        const v = sampleRow.values[target.id]
        if (v === undefined || v === null) return null
        if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v
        if (typeof v === 'object' && 'start' in v) {
          const start = (v as { start: string }).start
          const ms = Date.parse(start.length === 10 ? `${start}T00:00:00Z` : start)
          return Number.isFinite(ms) ? { kind: 'date' as const, ms, time: start.length > 10 } : null
        }
        if (Array.isArray(v))
          return v.map((item) => (typeof item === 'string' ? item : String((item as { name?: string })?.name ?? '')))
        return String(v)
      },
    })
    if (!res.ok) return { ok: false as const, message: res.message, inferred: inferFormulaResultType(draft) }
    return {
      ok: true as const,
      text: toText(res.value),
      inferred: inferFormulaResultType(draft, res.value),
    }
  })()

  const insertSnippet = (snippet: string) => {
    const el = areaRef.current
    if (!el) {
      setDraft((was) => `${was}${snippet}`)
      return
    }
    const start = el.selectionStart ?? draft.length
    const end = el.selectionEnd ?? draft.length
    const next = `${draft.slice(0, start)}${snippet}${draft.slice(end)}`
    setDraft(next)
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + snippet.length
      el.setSelectionRange(pos, pos)
    })
  }

  return (
    <div className="page-db__formula-editor">
      <div className="page-db__formula-code-wrap">
        <pre className="page-db__formula-highlight" aria-hidden="true">
          {highlightFormulaTokens(draft).map((t, idx) => (
            <span key={idx} className={`page-db__ftok--${t.kind}`}>
              {t.text}
            </span>
          ))}
        </pre>
        <textarea
          ref={areaRef}
          className="page-db__input page-db__formula-textarea"
          aria-label={`Formula of ${property.name}`}
          rows={3}
          disabled={locked}
          placeholder='e.g. prop("Budget") / prop("Hours")'
          value={draft}
          onChange={(e) => setDraft(e.currentTarget.value)}
        />
      </div>
      {!locked ? (
        <div className="page-db__formula-chips" aria-label="Insert properties and functions">
          {schema.properties
            .filter((x) => x.id !== property.id)
            .slice(0, 12)
            .map((x) => (
              <button
                key={x.id}
                type="button"
                className="page-db__formula-chip"
                onClick={() => insertSnippet(`prop("${x.name}")`)}
              >
                {x.name}
              </button>
            ))}
          {FORMULA_SNIPPETS.map((fn) => (
            <button key={fn} type="button" className="page-db__formula-chip is-fn" onClick={() => insertSnippet(fn)}>
              {fn})
            </button>
          ))}
        </div>
      ) : null}
      <div className="page-db__formula-preview">
        {preview.ok ? (
          <span className="page-db__muted">
            Preview: <strong>{preview.text || '—'}</strong> · Inferred: <code>{preview.inferred}</code>
          </span>
        ) : (
          <span className="page-db__error" role="alert">
            {preview.message}
          </span>
        )}
      </div>
      <div className="page-db__prop-config-row">
        <label className="page-db__field">
          <span>Result type</span>
          <Select
            aria-label={`Formula result type of ${property.name}`}
            disabled={locked}
            value={resultType}
            onChange={(e) => setResultType(e.currentTarget.value)}
          >
            <option value="auto">Auto ({preview.inferred})</option>
            <option value="text">Text</option>
            <option value="number">Number</option>
            <option value="checkbox">Checkbox</option>
            <option value="date">Date</option>
          </Select>
        </label>
        {!locked ? (
          <button
            type="button"
            className="page-db__btn page-db__btn--primary"
            disabled={!preview.ok}
            onClick={() =>
              onSave({
                expression: draft,
                ...(resultType !== 'auto' ? { resultType: resultType as FormulaResultType } : {}),
              })
            }
          >
            Save formula
          </button>
        ) : null}
      </div>
    </div>
  )
}

function PropertyConfigEditor({
  property,
  schema,
  locked,
  edit,
  links,
  sampleRow,
}: {
  readonly property: Property
  readonly schema: DatabaseSchema
  readonly locked: boolean
  readonly edit: (steps: readonly DatabaseStep[]) => void
  readonly links?: LinkTargets
  readonly sampleRow?: StoredRow
}) {
  const [newPersonName, setNewPersonName] = useState('')
  const [newPersonAvatar, setNewPersonAvatar] = useState('')
  const [newOptionName, setNewOptionName] = useState('')
  const saveConfig = (config: Record<string, unknown>) => {
    edit([{ op: 'setPropertyConfig', id: property.id, config }])
  }

  switch (property.type) {
    case 'number':
      return (
        <div className="page-db__prop-config">
          <label className="page-db__field">
            <span>Number format</span>
            <Select
              aria-label={`Format of ${property.name}`}
              disabled={locked}
              value={property.config.format}
              onChange={(e) => saveConfig({ ...property.config, format: e.currentTarget.value as NumberFormat })}
            >
              {NUMBER_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          </label>
          <label className="page-db__field">
            <span>Show as</span>
            <Select
              aria-label={`Display of ${property.name}`}
              disabled={locked}
              value={property.config.showAs}
              onChange={(e) => saveConfig({ ...property.config, showAs: e.currentTarget.value as NumberShowAs })}
            >
              <option value="number">Number</option>
              <option value="bar">Bar</option>
              <option value="ring">Ring</option>
            </Select>
          </label>
          {property.config.showAs !== 'number' ? (
            <>
              <label className="page-db__field">
                <span>Divide by</span>
                <input
                  type="number"
                  min={1}
                  className="page-db__input"
                  aria-label={`Divide by of ${property.name}`}
                  disabled={locked}
                  defaultValue={property.config.divideBy}
                  onBlur={(e) => {
                    const n = Number(e.currentTarget.value)
                    if (Number.isFinite(n) && n > 0 && n !== property.config.divideBy)
                      saveConfig({ ...property.config, divideBy: n })
                  }}
                />
              </label>
              <label className="page-db__field">
                <span>Color</span>
                <Select
                  aria-label={`Color of ${property.name}`}
                  disabled={locked}
                  value={property.config.color ?? 'green'}
                  onChange={(e) => saveConfig({ ...property.config, color: e.currentTarget.value as Color })}
                >
                  {COLORS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="page-db__field">
                <span>Show number</span>
                <input
                  type="checkbox"
                  aria-label={`Show number of ${property.name}`}
                  disabled={locked}
                  checked={property.config.showNumber !== false}
                  onChange={(e) => saveConfig({ ...property.config, showNumber: e.currentTarget.checked })}
                />
              </label>
            </>
          ) : null}
        </div>
      )

    case 'date':
      return (
        <div className="page-db__prop-config">
          <label className="page-db__field">
            <span>Include time</span>
            <input
              type="checkbox"
              aria-label={`Include time for ${property.name}`}
              disabled={locked}
              checked={property.config.includeTime}
              onChange={(e) => saveConfig({ ...property.config, includeTime: e.currentTarget.checked })}
            />
          </label>
          <label className="page-db__field">
            <span>Date format</span>
            <Select
              aria-label={`Date format of ${property.name}`}
              disabled={locked}
              value={property.config.dateFormat ?? ''}
              onChange={(e) => {
                const v = e.currentTarget.value
                const next: Record<string, unknown> = { ...property.config }
                if (v === '') delete next.dateFormat
                else next.dateFormat = v as DateFormatOption
                saveConfig(next)
              }}
            >
              <option value="">Default (Feb 19, 2027)</option>
              {DATE_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </Select>
          </label>
          <label className="page-db__field">
            <span>Time zone</span>
            <input
              type="text"
              className="page-db__input"
              aria-label={`Time zone of ${property.name}`}
              placeholder="e.g. UTC or America/New_York"
              disabled={locked}
              defaultValue={property.config.timeZone ?? ''}
              onBlur={(e) => {
                const v = e.currentTarget.value.trim()
                const next: Record<string, unknown> = { ...property.config }
                if (v === '') delete next.timeZone
                else next.timeZone = v
                saveConfig(next)
              }}
            />
          </label>
          <label className="page-db__field">
            <span>Reminder</span>
            <Select
              aria-label={`Reminder of ${property.name}`}
              disabled={locked}
              value={property.config.reminder ?? 'none'}
              onChange={(e) =>
                saveConfig({ ...property.config, reminder: e.currentTarget.value as DateReminderOption })
              }
            >
              {DATE_REMINDERS.map((r) => (
                <option key={r} value={r}>
                  {r.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          </label>
        </div>
      )

    case 'select':
    case 'multi_select':
    case 'status': {
      const options = property.config.options
      const moveOpt = (index: number, delta: -1 | 1) => {
        const to = index + delta
        if (to < 0 || to >= options.length) return
        const next = [...options]
        const [moved] = next.splice(index, 1)
        if (moved) next.splice(to, 0, moved)
        saveConfig({ ...property.config, options: next })
      }
      const renameOpt = (optId: string, nextName: string) => {
        const trimmed = nextName.trim().replace(/,/g, ' ')
        if (!trimmed) return
        saveConfig({ ...property.config, options: options.map((x) => (x.id === optId ? { ...x, name: trimmed } : x)) })
      }
      const deleteOpt = (optId: string) => {
        const nextOptions = options.filter((x) => x.id !== optId)
        if (property.type === 'status') {
          const nextGroups = property.config.groups.map((g) => ({
            ...g,
            optionIds: g.optionIds.filter((id) => id !== optId),
          }))
          saveConfig({ ...property.config, options: nextOptions, groups: nextGroups })
        } else {
          saveConfig({ ...property.config, options: nextOptions })
        }
      }
      const addOption = () => {
        const text = newOptionName.trim().replace(/,/g, ' ')
        if (!text) return
        const id = `o${Math.random().toString(36).slice(2, 10)}`
        const nextOptions = [...options, { id, name: text, color: 'default' as const }]
        if (property.type === 'status') {
          const nextGroups = property.config.groups.map((g, idx) =>
            idx === 0 ? { ...g, optionIds: [...g.optionIds, id] } : g,
          )
          saveConfig({ ...property.config, options: nextOptions, groups: nextGroups })
        } else {
          saveConfig({ ...property.config, options: nextOptions })
        }
        setNewOptionName('')
      }
      return (
        <div className="page-db__prop-config">
          {property.type === 'status' ? (
            <label className="page-db__field">
              <span>Show as</span>
              <Select
                aria-label={`Show status ${property.name} as`}
                disabled={locked}
                value={property.config.showAs ?? 'select'}
                onChange={(e) => saveConfig({ ...property.config, showAs: e.currentTarget.value as StatusShowAs })}
              >
                <option value="select">Select pill</option>
                <option value="checkbox">Checkbox</option>
              </Select>
            </label>
          ) : null}
          <div className="page-db__opt-list">
            {options.map((o, idx) => {
              const groupOf =
                property.type === 'status' ? property.config.groups.find((g) => g.optionIds.includes(o.id)) : undefined
              return (
                <div key={o.id} className="page-db__opt-row">
                  <OptionColorChip
                    option={o}
                    onChange={(color) => {
                      saveConfig({
                        ...property.config,
                        options: options.map((x) => (x.id === o.id ? { ...x, color } : x)),
                      })
                    }}
                  />
                  <input
                    className="page-db__input page-db__opt-name"
                    aria-label={`Rename option ${o.name}`}
                    defaultValue={o.name}
                    disabled={locked}
                    onBlur={(e) => {
                      if (e.currentTarget.value.trim() && e.currentTarget.value.trim() !== o.name)
                        renameOpt(o.id, e.currentTarget.value)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                  />
                  {property.type === 'status' ? (
                    <Select
                      aria-label={`Group for option ${o.name}`}
                      disabled={locked}
                      value={groupOf?.id ?? ''}
                      onChange={(e) => {
                        const targetGid = e.currentTarget.value
                        const nextGroups = property.config.groups.map((g) => ({
                          ...g,
                          optionIds:
                            g.id === targetGid
                              ? [...g.optionIds.filter((id) => id !== o.id), o.id]
                              : g.optionIds.filter((id) => id !== o.id),
                        }))
                        saveConfig({ ...property.config, groups: nextGroups })
                      }}
                    >
                      {property.config.groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </Select>
                  ) : null}
                  <button
                    type="button"
                    className="page-db__icon-btn"
                    aria-label={`Move option ${o.name} up`}
                    disabled={locked || idx === 0}
                    onClick={() => moveOpt(idx, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="page-db__icon-btn"
                    aria-label={`Move option ${o.name} down`}
                    disabled={locked || idx === options.length - 1}
                    onClick={() => moveOpt(idx, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="page-db__icon-btn"
                    aria-label={`Delete option ${o.name}`}
                    disabled={locked}
                    onClick={() => deleteOpt(o.id)}
                  >
                    ×
                  </button>
                </div>
              )
            })}
          </div>
          <div className="page-db__opt-add">
            <input
              className="page-db__input page-db__input--add"
              aria-label={`Add option to ${property.name}`}
              placeholder="New option"
              disabled={locked}
              value={newOptionName}
              onChange={(e) => setNewOptionName(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addOption()
                }
              }}
            />
            <button
              type="button"
              className="page-db__btn"
              disabled={locked || newOptionName.trim() === ''}
              onClick={addOption}
            >
              Add
            </button>
          </div>
        </div>
      )
    }

    case 'person': {
      const people = property.config.people
      const addPerson = () => {
        const trimmedName = newPersonName.trim()
        if (!trimmedName) return
        const avatar = newPersonAvatar.trim()
        if (avatar && !isSafeImageUrl(avatar)) return
        const nextPerson: PersonValue = {
          id: `pp_${Math.random().toString(36).slice(2, 10)}`,
          name: trimmedName,
          ...(avatar ? { avatarUrl: avatar } : {}),
        }
        saveConfig({ people: [...people, nextPerson] })
        setNewPersonName('')
        setNewPersonAvatar('')
      }
      return (
        <div className="page-db__prop-config">
          {people.map((person) => (
            <div key={person.id} className="page-db__opt-row">
              <input
                className="page-db__input"
                aria-label={`Person name ${person.name}`}
                defaultValue={person.name}
                disabled={locked}
                onBlur={(e) => {
                  const v = e.currentTarget.value.trim()
                  if (v && v !== person.name)
                    saveConfig({ people: people.map((x) => (x.id === person.id ? { ...x, name: v } : x)) })
                }}
              />
              <input
                className="page-db__input"
                aria-label={`Avatar URL for ${person.name}`}
                placeholder="Avatar URL"
                defaultValue={person.avatarUrl ?? ''}
                disabled={locked}
                onBlur={(e) => {
                  const v = e.currentTarget.value.trim()
                  if (v && !isSafeImageUrl(v)) return
                  saveConfig({
                    people: people.map((x) =>
                      x.id === person.id ? { id: x.id, name: x.name, ...(v ? { avatarUrl: v } : {}) } : x,
                    ),
                  })
                }}
              />
              <button
                type="button"
                className="page-db__icon-btn"
                aria-label={`Remove person ${person.name}`}
                disabled={locked}
                onClick={() => saveConfig({ people: people.filter((x) => x.id !== person.id) })}
              >
                ×
              </button>
            </div>
          ))}
          <div className="page-db__opt-add">
            <input
              className="page-db__input"
              aria-label={`New person name for ${property.name}`}
              placeholder="Person name"
              disabled={locked}
              value={newPersonName}
              onChange={(e) => setNewPersonName(e.currentTarget.value)}
            />
            <input
              className="page-db__input"
              aria-label={`New person avatar URL for ${property.name}`}
              placeholder="Avatar URL (optional)"
              disabled={locked}
              value={newPersonAvatar}
              onChange={(e) => setNewPersonAvatar(e.currentTarget.value)}
            />
            <button
              type="button"
              className="page-db__btn"
              disabled={locked || newPersonName.trim() === ''}
              onClick={addPerson}
            >
              Add
            </button>
          </div>
        </div>
      )
    }

    case 'unique_id':
      return (
        <div className="page-db__prop-config">
          <label className="page-db__field">
            <span>Prefix</span>
            <input
              className="page-db__input"
              aria-label={`Prefix of ${property.name}`}
              placeholder="e.g. TASK"
              disabled={locked}
              defaultValue={property.config.prefix}
              onBlur={(e) => {
                const v = e.currentTarget.value.trim()
                if (v !== property.config.prefix) saveConfig({ prefix: v })
              }}
            />
          </label>
        </div>
      )

    case 'button':
      return (
        <div className="page-db__prop-config">
          <label className="page-db__field">
            <span>Button label</span>
            <input
              className="page-db__input"
              aria-label={`Button label of ${property.name}`}
              placeholder={property.name}
              disabled={locked}
              defaultValue={property.config.label ?? ''}
              onBlur={(e) => {
                const label = e.currentTarget.value.trim()
                saveConfig({ ...property.config, ...(label ? { label } : { label: undefined }) })
              }}
            />
          </label>
          <label className="page-db__field">
            <span>Confirmation message</span>
            <input
              className="page-db__input"
              aria-label={`Confirm message of ${property.name}`}
              placeholder="Optional confirmation prompt"
              disabled={locked}
              defaultValue={property.config.confirm ?? ''}
              onBlur={(e) => {
                const confirm = e.currentTarget.value.trim()
                saveConfig({ ...property.config, ...(confirm ? { confirm } : { confirm: undefined }) })
              }}
            />
          </label>
          <ActionStepsEditor
            steps={property.config.action}
            schema={schema}
            databases={links?.databases ?? []}
            disabled={locked}
            onChange={(action: readonly ActionStep[]) => saveConfig({ ...property.config, action })}
          />
        </div>
      )

    case 'relation':
      return (
        <div className="page-db__prop-config">
          <label className="page-db__field">
            <span>Target database</span>
            <Select
              aria-label={`Target database of ${property.name}`}
              disabled={locked}
              value={property.config.targetDatabaseId}
              onChange={(e) => saveConfig({ ...property.config, targetDatabaseId: e.currentTarget.value })}
            >
              {(links?.databases ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title || d.id}
                </option>
              ))}
            </Select>
          </label>
          <label className="page-db__field">
            <span>Limit to one</span>
            <input
              type="checkbox"
              aria-label={`Limit to one for ${property.name}`}
              disabled={locked}
              checked={property.config.limitOne}
              onChange={(e) => saveConfig({ ...property.config, limitOne: e.currentTarget.checked })}
            />
          </label>
          <label className="page-db__field">
            <span>Two-way relation</span>
            <input
              type="checkbox"
              aria-label={`Two-way for ${property.name}`}
              disabled={locked}
              checked={property.config.reverseId !== null}
              onChange={(e) =>
                saveConfig({
                  ...property.config,
                  reverseId: e.currentTarget.checked ? (property.config.reverseId ?? newReverseId()) : null,
                })
              }
            />
          </label>
        </div>
      )

    case 'rollup': {
      const relations = schema.properties.filter((x) => x.type === 'relation')
      const rel = relations.find((r) => r.id === property.config.relation)
      const targetDb = links?.databases.find((d) => rel?.type === 'relation' && d.id === rel.config.targetDatabaseId)
      return (
        <div className="page-db__prop-config">
          <label className="page-db__field">
            <span>Relation</span>
            <Select
              aria-label={`Rollup relation of ${property.name}`}
              disabled={locked}
              value={property.config.relation}
              onChange={(e) => saveConfig({ ...property.config, relation: e.currentTarget.value })}
            >
              {relations.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="page-db__field">
            <span>Target property</span>
            <Select
              aria-label={`Rollup property of ${property.name}`}
              disabled={locked}
              value={property.config.property}
              onChange={(e) => saveConfig({ ...property.config, property: e.currentTarget.value })}
            >
              {(targetDb?.properties ?? []).map((tp) => (
                <option key={tp.id} value={tp.id}>
                  {tp.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="page-db__field">
            <span>Calculation</span>
            <Select
              aria-label={`Rollup calculation of ${property.name}`}
              disabled={locked}
              value={property.config.calculation}
              onChange={(e) => saveConfig({ ...property.config, calculation: e.currentTarget.value })}
            >
              {ROLLUP_CALCS.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          </label>
        </div>
      )
    }

    case 'formula':
      return (
        <FormulaConfigEditor
          property={property}
          schema={schema}
          sampleRow={sampleRow}
          locked={locked}
          onSave={(cfg) => saveConfig(cfg)}
        />
      )

    default:
      return null
  }
}

const CONFIGURABLE_TYPES = new Set<PropertyType>([
  'number',
  'date',
  'select',
  'multi_select',
  'status',
  'person',
  'unique_id',
  'button',
  'relation',
  'rollup',
  'formula',
])

export function PropertiesPanel({
  schema,
  view,
  locked,
  edit,
  links,
  focusedPropertyId,
  sampleRow,
}: PanelProps & {
  readonly links?: LinkTargets
  readonly focusedPropertyId?: string | null
  readonly sampleRow?: StoredRow
}) {
  const [expandedProp, setExpandedProp] = useState<string | null>(focusedPropertyId ?? null)
  const [expression, setExpression] = useState('')
  const [resultType, setResultType] = useState('auto')
  const [target, setTarget] = useState('')
  const [twoWay, setTwoWay] = useState(true)
  const [limitOne, setLimitOne] = useState(false)
  const [rollupRelation, setRollupRelation] = useState('')
  const [rollupProp, setRollupProp] = useState('')
  const [rollupCalc, setRollupCalc] = useState('count')
  const [numFormat, setNumFormat] = useState<NumberFormat>('number')
  const [dateIncludeTime, setDateIncludeTime] = useState(false)
  const [uidPrefix, setUidPrefix] = useState('')
  const relations = schema.properties.filter((x) => x.type === 'relation')
  const rollupTarget = relations.find((r) => r.id === (rollupRelation || relations[0]?.id))
  const rollupDb = links?.databases.find(
    (d) => rollupTarget?.type === 'relation' && d.id === rollupTarget.config.targetDatabaseId,
  )
  const cols = columnsFor(schema, view)
  const [name, setName] = useState('')
  const [type, setType] = useState<PropertyType>('text')
  const addable = PROPERTY_TYPES.filter((t) => t !== 'title')
  const activeProp = expandedProp ?? focusedPropertyId ?? null
  const changeView = (columns: ReturnType<typeof moveColumn>) => {
    edit([{ op: 'updateView', id: view.id, changes: { columns } }])
  }
  return (
    <div className="page-db__props">
      {cols.map((c, i) => {
        const p = c.property
        const configurable = CONFIGURABLE_TYPES.has(p.type)
        const isOpen =
          activeProp === p.id ||
          p.type === 'select' ||
          p.type === 'multi_select' ||
          p.type === 'status' ||
          p.type === 'formula'
        return (
          <div key={p.id} className="page-db__prop" data-prop={p.name}>
            <div className="page-db__prop-row">
              <input
                type="checkbox"
                aria-label={`Show ${p.name}`}
                checked={c.visible}
                disabled={locked || p.type === 'title'}
                onChange={(e) => {
                  changeView(setColumnVisible(cols, p.id, e.currentTarget.checked))
                }}
              />
              <input
                className="page-db__input"
                aria-label={`Rename ${p.name}`}
                defaultValue={p.name}
                disabled={locked}
                onBlur={(e) => {
                  const next = e.currentTarget.value.trim()
                  if (next && next !== p.name) edit([{ op: 'renameProperty', id: p.id, name: next }])
                  else e.currentTarget.value = p.name
                }}
              />
              {p.type === 'title' ? (
                <span className="page-db__muted">Title</span>
              ) : (
                <Select
                  aria-label={`Type of ${p.name}`}
                  disabled={locked}
                  value={p.type}
                  onChange={(e) => {
                    edit([{ op: 'changePropertyType', id: p.id, type: e.currentTarget.value as PropertyType }])
                  }}
                >
                  {addable.map((t) => (
                    <option key={t} value={t}>
                      {typeLabel(t)}
                    </option>
                  ))}
                </Select>
              )}
              {configurable ? (
                <button
                  type="button"
                  className={`page-db__btn${activeProp === p.id ? ' is-active' : ''}`}
                  aria-label={`Configure ${p.name}`}
                  aria-expanded={isOpen}
                  onClick={() => setExpandedProp((cur) => (cur === p.id ? null : p.id))}
                >
                  Config
                </button>
              ) : null}
              <button
                type="button"
                className="page-db__icon-btn"
                aria-label={`Move ${p.name} up`}
                disabled={locked || i === 0}
                onClick={() => {
                  changeView(moveColumn(cols, p.id, i - 1))
                }}
              >
                ↑
              </button>
              <button
                type="button"
                className="page-db__icon-btn"
                aria-label={`Move ${p.name} down`}
                disabled={locked || i === cols.length - 1}
                onClick={() => {
                  changeView(moveColumn(cols, p.id, i + 1))
                }}
              >
                ↓
              </button>
              {p.type === 'title' ? null : (
                <button
                  type="button"
                  className="page-db__icon-btn"
                  aria-label={`Delete ${p.name}`}
                  disabled={locked}
                  onClick={() => {
                    edit([{ op: 'removeProperty', id: p.id }])
                  }}
                >
                  ×
                </button>
              )}
            </div>
            {configurable && isOpen ? (
              <PropertyConfigEditor
                property={p}
                schema={schema}
                locked={locked}
                edit={edit}
                links={links}
                sampleRow={sampleRow}
              />
            ) : null}
          </div>
        )
      })}
      <form
        className="page-db__prop-add"
        onSubmit={(e) => {
          e.preventDefault()
          const trimmed = name.trim()
          if (!trimmed) return
          let config: Record<string, unknown> | undefined
          if (type === 'number') config = { format: numFormat, showAs: 'number', divideBy: 100 }
          if (type === 'date') config = { includeTime: dateIncludeTime }
          if (type === 'unique_id') config = { prefix: uidPrefix.trim() }
          if (type === 'formula') config = { expression, ...(resultType !== 'auto' ? { resultType } : {}) }
          if (type === 'relation')
            config = {
              targetDatabaseId: target || (links?.databases[0]?.id ?? ''),
              reverseId: twoWay ? newReverseId() : null,
              limitOne,
            }
          if (type === 'rollup')
            config = {
              relation: rollupRelation || (relations[0]?.id ?? ''),
              property: rollupProp || (rollupDb?.properties[0]?.id ?? ''),
              calculation: rollupCalc,
            }
          edit([{ op: 'addProperty', name: trimmed, type, ...(config ? { config } : {}) }])
          setName('')
          setExpression('')
          setUidPrefix('')
        }}
      >
        <input
          className="page-db__input"
          aria-label="New property name"
          placeholder="New property"
          disabled={locked}
          value={name}
          onChange={(e) => {
            setName(e.currentTarget.value)
          }}
        />
        <Select
          aria-label="New property type"
          disabled={locked}
          value={type}
          onChange={(e) => {
            setType(e.currentTarget.value as PropertyType)
          }}
        >
          {addable.map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </Select>
        {type === 'number' ? (
          <Select
            aria-label="New number format"
            value={numFormat}
            onChange={(e) => setNumFormat(e.currentTarget.value as NumberFormat)}
          >
            {NUMBER_FORMATS.map((fmt) => (
              <option key={fmt} value={fmt}>
                {fmt.replace(/_/g, ' ')}
              </option>
            ))}
          </Select>
        ) : null}
        {type === 'date' ? (
          <label>
            <input
              type="checkbox"
              checked={dateIncludeTime}
              onChange={(e) => setDateIncludeTime(e.currentTarget.checked)}
            />{' '}
            Include time
          </label>
        ) : null}
        {type === 'unique_id' ? (
          <input
            className="page-db__input"
            aria-label="New ID prefix"
            placeholder="Prefix (e.g. TASK)"
            value={uidPrefix}
            onChange={(e) => setUidPrefix(e.currentTarget.value)}
          />
        ) : null}
        {type === 'formula' ? (
          <>
            <input
              className="page-db__input"
              aria-label="Formula"
              placeholder='prop("Price") * 2'
              value={expression}
              onChange={(e) => {
                setExpression(e.currentTarget.value)
              }}
            />
            <Select
              aria-label="Formula result"
              value={resultType}
              onChange={(e) => {
                setResultType(e.currentTarget.value)
              }}
            >
              <option value="auto">auto</option>
              {['text', 'number', 'checkbox', 'date'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </>
        ) : null}
        {type === 'relation' ? (
          <>
            <Select
              aria-label="Related database"
              value={target || (links?.databases[0]?.id ?? '')}
              onChange={(e) => {
                setTarget(e.currentTarget.value)
              }}
            >
              {(links?.databases ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title || 'Untitled'}
                </option>
              ))}
            </Select>
            <label>
              <input
                type="checkbox"
                checked={twoWay}
                onChange={(e) => {
                  setTwoWay(e.currentTarget.checked)
                }}
              />{' '}
              Two-way
            </label>
            <label>
              <input
                type="checkbox"
                checked={limitOne}
                onChange={(e) => {
                  setLimitOne(e.currentTarget.checked)
                }}
              />{' '}
              Limit to one
            </label>
          </>
        ) : null}
        {type === 'rollup' ? (
          <>
            <Select
              aria-label="Rollup relation"
              value={rollupRelation || (relations[0]?.id ?? '')}
              onChange={(e) => {
                setRollupRelation(e.currentTarget.value)
                setRollupProp('')
              }}
            >
              {relations.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Rollup property"
              value={rollupProp || (rollupDb?.properties[0]?.id ?? '')}
              onChange={(e) => {
                setRollupProp(e.currentTarget.value)
              }}
            >
              {(rollupDb?.properties ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Rollup calculation"
              value={rollupCalc}
              onChange={(e) => {
                setRollupCalc(e.currentTarget.value)
              }}
            >
              {ROLLUP_CALCS.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ')}
                </option>
              ))}
            </Select>
          </>
        ) : null}
        <button type="submit" className="page-db__btn" disabled={locked || name.trim() === ''}>
          Add
        </button>
      </form>
    </div>
  )
}

// ---- view settings and colors -----------------------------------------------------------------------------------

export function SettingsPanel({
  schema,
  view,
  locked,
  edit,
  databaseId,
  selfRelations = [],
  exportRows,
}: PanelProps & {
  readonly databaseId?: string
  readonly selfRelations?: readonly Property[]
  readonly exportRows?: readonly StoredRow[]
}) {
  const csvInputRef = useRef<HTMLInputElement | null>(null)
  const [importNote, setImportNote] = useState<string | null>(null)
  const set = (changes: Partial<View>) => {
    edit([{ op: 'updateView', id: view.id, changes }])
  }
  const rules = view.colors
  const download = () => {
    const blob = new Blob([exportCsv(schema, exportRows ?? [])], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${schema.title || 'database'}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }
  const handleImportCsv = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result ?? '')
      const mapped = mapCsvRowsToSchema(text, schema)
      if (mapped.steps.length === 0) {
        setImportNote('No rows found in CSV.')
        return
      }
      edit(mapped.steps)
      setImportNote(`Imported ${String(mapped.rowCount)} ${mapped.rowCount === 1 ? 'row' : 'rows'}.`)
    }
    reader.readAsText(file)
  }
  const turnOnSubItems = () => {
    if (!databaseId || locked) return
    const existing = selfRelations[0]
    if (existing) {
      set({ options: { ...view.options, subItems: existing.id } })
      return
    }
    const parentId = `p${Math.random().toString(36).slice(2, 10)}`
    const subId = `p${Math.random().toString(36).slice(2, 10)}`
    const taken = new Set(schema.properties.map((p) => p.name.toLowerCase()))
    let parentName = 'Parent item'
    for (let n = 2; taken.has(parentName.toLowerCase()); n++) parentName = `Parent item ${String(n)}`
    edit([
      {
        op: 'addProperty',
        id: parentId,
        name: parentName,
        type: 'relation',
        config: { targetDatabaseId: databaseId, reverseId: subId, limitOne: true },
      },
      { op: 'updateView', id: view.id, changes: { options: { ...view.options, subItems: parentId } } },
    ])
  }
  return (
    <div className="page-db__conditions">
      <div className="page-db__csv-actions">
        {exportRows ? (
          <button type="button" className="page-db__export" onClick={download}>
            Export as CSV
          </button>
        ) : null}
        {!locked ? (
          <>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              aria-label="Import CSV file"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0]
                if (f) handleImportCsv(f)
                e.currentTarget.value = ''
              }}
            />
            <button type="button" className="page-db__btn" onClick={() => csvInputRef.current?.click()}>
              Import CSV
            </button>
          </>
        ) : null}
      </div>
      {importNote ? <p className="page-db__muted">{importNote}</p> : null}
      <label className="page-db__field">
        <span>Show database title</span>
        <input
          type="checkbox"
          aria-label="Show database title"
          disabled={locked}
          checked={schema.showTitle !== false}
          onChange={(e) => {
            edit([{ op: 'updateDatabase', changes: { showTitle: e.currentTarget.checked } }])
          }}
        />
      </label>
      <label className="page-db__field">
        <span>Open pages in</span>
        <Select
          aria-label="Open pages in"
          disabled={locked}
          value={view.openPagesIn}
          onChange={(e) => {
            set({ openPagesIn: e.currentTarget.value as View['openPagesIn'] })
          }}
        >
          <option value="side">Side peek</option>
          <option value="center">Center peek</option>
          <option value="full">Full page</option>
        </Select>
      </label>
      <label className="page-db__field">
        <span>Wrap cells</span>
        <input
          type="checkbox"
          disabled={locked}
          checked={view.wrapCells}
          onChange={(e) => {
            set({ wrapCells: e.currentTarget.checked })
          }}
        />
      </label>
      <label className="page-db__field">
        <span>Vertical lines</span>
        <input
          type="checkbox"
          disabled={locked}
          checked={view.showVerticalLines}
          onChange={(e) => {
            set({ showVerticalLines: e.currentTarget.checked })
          }}
        />
      </label>
      {view.layout === 'table' ? (
        <label className="page-db__field">
          <span>Row density</span>
          <Select
            aria-label="Row density"
            disabled={locked}
            value={view.rowDensity ?? 'default'}
            onChange={(e) => {
              set({ rowDensity: e.currentTarget.value as RowDensity })
            }}
          >
            <option value="compact">Compact</option>
            <option value="default">Default</option>
            <option value="comfortable">Comfortable</option>
          </Select>
        </label>
      ) : null}
      {view.layout === 'table' || view.layout === 'list' ? (
        <div className="page-db__field">
          <span>Sub-items</span>
          <span className="page-db__subitems-ctrl">
            <Select
              aria-label="Sub-items property"
              disabled={locked}
              value={typeof view.options['subItems'] === 'string' ? view.options['subItems'] : ''}
              onChange={(e) => {
                set({ options: { ...view.options, subItems: e.currentTarget.value } })
              }}
            >
              <option value="">Off</option>
              {selfRelations.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
            {!locked && !(typeof view.options['subItems'] === 'string' && view.options['subItems']) ? (
              <button type="button" className="page-db__btn" onClick={turnOnSubItems}>
                Turn on sub-items
              </button>
            ) : null}
          </span>
        </div>
      ) : null}
      {view.layout === 'calendar' ? (
        <>
          <label className="page-db__field">
            <span>Week starts on</span>
            <Select
              aria-label="Calendar week start"
              disabled={locked}
              value={view.options['weekStart'] === 1 ? '1' : '0'}
              onChange={(e) => {
                set({ options: { ...view.options, weekStart: Number(e.currentTarget.value) } })
              }}
            >
              <option value="0">Sunday</option>
              <option value="1">Monday</option>
            </Select>
          </label>
          <label className="page-db__field">
            <span>Show weekends</span>
            <input
              type="checkbox"
              aria-label="Show weekends"
              disabled={locked}
              checked={view.options['hideWeekends'] !== true}
              onChange={(e) => {
                set({ options: { ...view.options, hideWeekends: !e.currentTarget.checked } })
              }}
            />
          </label>
        </>
      ) : null}
      {view.layout === 'timeline' ? (
        <>
          <label className="page-db__field">
            <span>End date</span>
            <Select
              aria-label="Timeline end date"
              disabled={locked}
              value={typeof view.options['endDateProperty'] === 'string' ? view.options['endDateProperty'] : ''}
              onChange={(e) => {
                set({ options: { ...view.options, endDateProperty: e.currentTarget.value } })
              }}
            >
              <option value="">Same date range</option>
              {schema.properties
                .filter((x) => x.type === 'date')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </Select>
          </label>
          <label className="page-db__field">
            <span>Dependencies</span>
            <Select
              aria-label="Dependencies property"
              disabled={locked}
              value={typeof view.options['dependencies'] === 'string' ? view.options['dependencies'] : ''}
              onChange={(e) => {
                set({ options: { ...view.options, dependencies: e.currentTarget.value } })
              }}
            >
              <option value="">Off</option>
              {schema.properties
                .filter((x) => x.type === 'relation')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} (blocked by)
                  </option>
                ))}
            </Select>
          </label>
        </>
      ) : null}
      {view.layout === 'board' || view.layout === 'gallery' ? (
        <fieldset className="page-db__field page-db__field--checks">
          <legend>Card properties</legend>
          {cardPropertyChoices(schema, view).map((p) => {
            const current = Array.isArray(view.options['cardProperties'])
              ? view.options['cardProperties'].filter((v): v is string => typeof v === 'string')
              : null
            const choices = cardPropertyChoices(schema, view)
            return (
              <label key={p.id} className="page-db__check">
                <input
                  type="checkbox"
                  checked={current === null || current.includes(p.id)}
                  disabled={locked}
                  onChange={(e) => {
                    const next = toggleCardProperty(current, choices, p.id, e.currentTarget.checked)
                    set({ options: { ...view.options, cardProperties: [...next] } })
                  }}
                />
                <span>{p.name}</span>
              </label>
            )
          })}
        </fieldset>
      ) : null}
      {view.layout === 'board' || view.layout === 'gallery' ? (
        <>
          <label className="page-db__check">
            <input
              type="checkbox"
              checked={view.options['cardLabels'] === true}
              disabled={locked}
              onChange={(e) => {
                set({ options: { ...view.options, cardLabels: e.currentTarget.checked } })
              }}
            />
            <span>Property labels</span>
          </label>
          <label className="page-db__field">
            <span>Cover</span>
            <Select
              aria-label="Card cover"
              disabled={locked}
              value={typeof view.options['cover'] === 'string' ? view.options['cover'] : ''}
              onChange={(e) => {
                set({ options: { ...view.options, cover: e.currentTarget.value } })
              }}
            >
              <option value="">None</option>
              <option value="__page_cover__">Page cover</option>
              <option value="__page_content__">Page content</option>
              {schema.properties
                .filter((x) => x.type === 'files')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </Select>
          </label>
          <label className="page-db__field">
            <span>Image fit</span>
            <Select
              aria-label="Cover image fit"
              disabled={locked}
              value={view.options['coverFit'] === 'contain' ? 'contain' : 'cover'}
              onChange={(e) => {
                set({ options: { ...view.options, coverFit: e.currentTarget.value } })
              }}
            >
              <option value="cover">Cover (fill)</option>
              <option value="contain">Contain (fit)</option>
            </Select>
          </label>
        </>
      ) : null}
      {view.layout === 'board' ? (
        <label className="page-db__check">
          <input
            type="checkbox"
            aria-label="Color columns"
            checked={view.options['colorColumns'] === true}
            disabled={locked}
            onChange={(e) => {
              set({ options: { ...view.options, colorColumns: e.currentTarget.checked } })
            }}
          />
          <span>Color columns</span>
        </label>
      ) : null}
      {view.layout === 'gallery' ? (
        <label className="page-db__field">
          <span>Card size</span>
          <Select
            aria-label="Card size"
            disabled={locked}
            value={typeof view.options['cardSize'] === 'string' ? view.options['cardSize'] : 'medium'}
            onChange={(e) => {
              set({ options: { ...view.options, cardSize: e.currentTarget.value } })
            }}
          >
            <option value="small">Small</option>
            <option value="medium">Medium</option>
            <option value="large">Large</option>
          </Select>
        </label>
      ) : null}
      {view.layout === 'table' ? (
        <label className="page-db__field">
          <span>Freeze columns</span>
          <input
            type="number"
            min={0}
            max={Math.max(0, schema.properties.length - 1)}
            aria-label="Freeze columns"
            disabled={locked}
            value={view.frozenColumns}
            onChange={(e) => {
              set({ frozenColumns: Math.max(0, Math.floor(Number(e.currentTarget.value) || 0)) })
            }}
          />
        </label>
      ) : null}
      <div className="page-db__section">Conditional color</div>
      {rules.map((r) => (
        <div key={r.id} className="page-db__color-rule">
          <FilterEditor
            schema={schema}
            filter={r.filter}
            onChange={(next) => {
              if (next) set({ colors: rules.map((x) => (x.id === r.id ? { ...x, filter: next } : x)) })
            }}
          />
          <div className="page-db__condition">
            <Select
              aria-label="Background color"
              disabled={locked}
              value={r.color}
              onChange={(e) => {
                set({
                  colors: rules.map((x) => (x.id === r.id ? { ...x, color: e.currentTarget.value as Color } : x)),
                })
              }}
            >
              {COLORS.map((c) => (
                <option key={c} value={c}>
                  Bg: {c}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Text color"
              disabled={locked}
              value={r.textColor ?? ''}
              onChange={(e) => {
                const tc = e.currentTarget.value
                set({
                  colors: rules.map((x) =>
                    x.id === r.id
                      ? {
                          id: x.id,
                          color: x.color,
                          filter: x.filter,
                          target: x.target,
                          ...(tc ? { textColor: tc as Color } : {}),
                        }
                      : x,
                  ),
                })
              }}
            >
              <option value="">Text: default</option>
              {COLORS.filter((c) => c !== 'default').map((c) => (
                <option key={c} value={c}>
                  Text: {c}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Color target"
              disabled={locked}
              value={r.target === 'row' ? 'row' : r.target.property}
              onChange={(e) => {
                const v = e.currentTarget.value
                set({
                  colors: rules.map((x) =>
                    x.id === r.id ? { ...x, target: v === 'row' ? 'row' : { property: v } } : x,
                  ),
                })
              }}
            >
              <option value="row">Whole row</option>
              {schema.properties.map((p) => (
                <option key={p.id} value={p.id}>
                  Cell: {p.name}
                </option>
              ))}
            </Select>
            <button
              type="button"
              className="page-db__icon-btn"
              aria-label="Remove color rule"
              disabled={locked}
              onClick={() => {
                set({ colors: rules.filter((x) => x.id !== r.id) })
              }}
            >
              ×
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        className="page-db__link-btn"
        disabled={locked}
        onClick={() => {
          const first = schema.properties[0]
          if (!first) return
          set({
            colors: [
              ...rules,
              {
                id: `c${Math.random().toString(36).slice(2, 10)}`,
                color: 'yellow',
                filter: newCondition(first),
                target: 'row',
              },
            ],
          })
        }}
      >
        + Add color rule
      </button>
    </div>
  )
}

export { calculationsFor }

// ---- templates -------------------------------------------------------------------------------------------------

/** Lists a database's templates: icon, rename, default toggle, repeat interval, value/body editor and delete. */
export function TemplatesPanel({
  schema,
  locked,
  edit,
  onEditValues,
}: PanelProps & { readonly onEditValues?: (templateId: string) => void }) {
  return (
    <div className="page-db__templates">
      {schema.templates.length === 0 ? (
        <p className="page-db__muted">
          No templates yet. A template fills in a new row (including @Today and @Now tokens).
        </p>
      ) : (
        <p className="page-db__muted">Tip: use @Today or @Now in text/date values for dynamic dates.</p>
      )}
      <ul className="page-db__template-list">
        {schema.templates.map((t) => (
          <li key={t.id} className="page-db__template">
            <input
              className="page-db__input page-db__template-icon"
              aria-label={`Icon for ${t.name}`}
              placeholder="📄"
              maxLength={4}
              defaultValue={t.icon ?? ''}
              disabled={locked}
              onBlur={(e) => {
                const icon = e.currentTarget.value.trim() || null
                if (icon !== (t.icon ?? null)) edit([{ op: 'updateTemplate', id: t.id, changes: { icon } }])
              }}
            />
            <input
              className="page-db__template-name"
              aria-label="Template name"
              defaultValue={t.name}
              disabled={locked}
              onBlur={(e) => {
                const name = e.currentTarget.value.trim()
                if (name && name !== t.name) edit([{ op: 'updateTemplate', id: t.id, changes: { name } }])
              }}
            />
            <Select
              aria-label={`Repeat ${t.name}`}
              value={t.repeat ?? ''}
              disabled={locked}
              onChange={(e) => {
                const v = e.currentTarget.value
                edit([
                  {
                    op: 'updateTemplate',
                    id: t.id,
                    changes: { repeat: v === '' ? null : (v as RepeatInterval) },
                  },
                ])
              }}
            >
              <option value="">Does not repeat</option>
              {REPEAT_INTERVALS.map((r) => (
                <option key={r} value={r}>{`Every ${r}`}</option>
              ))}
            </Select>
            <button
              type="button"
              className={`page-db__btn${t.isDefault ? ' is-active' : ''}`}
              aria-pressed={t.isDefault === true}
              disabled={locked}
              onClick={() => {
                edit([{ op: 'updateTemplate', id: t.id, changes: { isDefault: !t.isDefault } }])
              }}
            >
              {t.isDefault ? 'Default' : 'Set as default'}
            </button>
            <button
              type="button"
              className="page-db__btn"
              onClick={() => {
                onEditValues?.(t.id)
              }}
            >
              Edit values
            </button>
            <button
              type="button"
              className="page-db__icon-btn"
              aria-label={`Delete template ${t.name}`}
              disabled={locked}
              onClick={() => {
                edit([{ op: 'removeTemplate', id: t.id }])
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="page-db__btn"
        disabled={locked}
        onClick={() => {
          edit([{ op: 'addTemplate', name: 'Untitled template' }])
        }}
      >
        New template
      </button>
    </div>
  )
}
