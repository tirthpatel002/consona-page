import { useState } from 'react'
import { OptionColorChip } from './optionColor'
import { calculationsFor, filterOps } from '../query'
import { propertyType } from '../properties'
import type { DatabaseStep } from '../engine'
import { exportCsv } from '../csv'
import {
  COLORS,
  MAX_FILTER_DEPTH,
  PROPERTY_TYPES,
  REPEAT_INTERVALS,
  type Color,
  type DatabaseSchema,
  type StoredRow,
  type FilterCondition,
  type FilterNode,
  type Property,
  type PropertyType,
  type RepeatInterval,
  type RowDensity,
  type SelectOption,
  type SortRule,
  type View,
} from '../types'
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

export function GroupPanel({ schema, view, locked, edit }: PanelProps) {
  const rule = view.group
  const groupable = schema.properties.filter((p) => p.type !== 'files')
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
      {rule && schema.properties.find((p) => p.id === rule.property)?.type === 'date' ? (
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
                  changes: { group: { ...rule, by: e.currentTarget.value as 'day' | 'week' | 'month' | 'year' } },
                },
              ])
            }}
          >
            {(['day', 'week', 'month', 'year'] as const).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
        </label>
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
const ROLLUP_CALCS = [
  'count',
  'count_values',
  'count_unique',
  'count_empty',
  'count_not_empty',
  'sum',
  'average',
  'median',
  'min',
  'max',
  'show_original',
] as const

export function PropertiesPanel({ schema, view, locked, edit, links }: PanelProps & { readonly links?: LinkTargets }) {
  const [expression, setExpression] = useState('')
  const [resultType, setResultType] = useState('text')
  const [target, setTarget] = useState('')
  const [twoWay, setTwoWay] = useState(true)
  const [limitOne, setLimitOne] = useState(false)
  const [rollupRelation, setRollupRelation] = useState('')
  const [rollupProp, setRollupProp] = useState('')
  const [rollupCalc, setRollupCalc] = useState('count')
  const relations = schema.properties.filter((x) => x.type === 'relation')
  const rollupTarget = relations.find((r) => r.id === rollupRelation)
  const rollupDb = links?.databases.find(
    (d) => rollupTarget?.type === 'relation' && d.id === rollupTarget.config.targetDatabaseId,
  )
  const cols = columnsFor(schema, view)
  const [name, setName] = useState('')
  const [type, setType] = useState<PropertyType>('text')
  const [option, setOption] = useState<Record<string, string>>({})
  const addable = PROPERTY_TYPES.filter((t) => t !== 'title')
  const changeView = (columns: ReturnType<typeof moveColumn>) => {
    edit([{ op: 'updateView', id: view.id, changes: { columns } }])
  }
  return (
    <div className="page-db__props">
      {cols.map((c, i) => {
        const p = c.property
        const options =
          p.type === 'select' || p.type === 'multi_select' || p.type === 'status' ? p.config.options : null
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
            {p.type === 'formula' ? (
              <div className="page-db__prop-options">
                <input
                  className="page-db__input"
                  aria-label={`Formula of ${p.name}`}
                  defaultValue={p.config.expression}
                  disabled={locked}
                  onBlur={(e) => {
                    if (e.currentTarget.value !== p.config.expression)
                      edit([
                        {
                          op: 'setPropertyConfig',
                          id: p.id,
                          config: { ...p.config, expression: e.currentTarget.value },
                        },
                      ])
                  }}
                />
              </div>
            ) : null}
            {options ? (
              <div className="page-db__prop-options">
                {options.map((o) => (
                  <OptionColorChip
                    key={o.id}
                    option={o}
                    onChange={(color) => {
                      edit([
                        {
                          op: 'setPropertyConfig',
                          id: p.id,
                          config: { ...p.config, options: options.map((x) => (x.id === o.id ? { ...x, color } : x)) },
                        },
                      ])
                    }}
                  />
                ))}
                <input
                  className="page-db__input page-db__input--add"
                  aria-label={`Add option to ${p.name}`}
                  placeholder="New option"
                  disabled={locked}
                  value={option[p.id] ?? ''}
                  onChange={(e) => {
                    setOption({ ...option, [p.id]: e.currentTarget.value })
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    const text = (option[p.id] ?? '').trim()
                    if (!text) return
                    const id = `o${Math.random().toString(36).slice(2, 10)}`
                    const next = [...options, { id, name: text, color: 'default' as const }]
                    const extra = p.type === 'status' ? { groups: p.config.groups } : {}
                    edit([{ op: 'setPropertyConfig', id: p.id, config: { ...p.config, ...extra, options: next } }])
                    setOption({ ...option, [p.id]: '' })
                  }}
                />
              </div>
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
          if (type === 'formula') config = { expression, resultType }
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
  selfRelations = [],
  exportRows,
}: PanelProps & { readonly selfRelations?: readonly Property[]; readonly exportRows?: readonly StoredRow[] }) {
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
  return (
    <div className="page-db__conditions">
      {exportRows ? (
        <button type="button" className="page-db__export" onClick={download}>
          Export as CSV
        </button>
      ) : null}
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
      {view.layout === 'table' ? (
        <label className="page-db__field">
          <span>Sub-items</span>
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
        </label>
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
      ) : null}
      {view.layout === 'gallery' ? (
        <>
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
              {schema.properties
                .filter((x) => x.type === 'files')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </Select>
          </label>
        </>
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
      {rules.map((r) => {
        const single: FilterCondition | null = 'property' in r.filter ? r.filter : null
        return (
          <div key={r.id} className="page-db__color-rule">
            {single ? (
              <ConditionList
                schema={schema}
                conditions={[single]}
                addLabel=""
                onChange={(next) => {
                  const [c] = next
                  if (c) set({ colors: rules.map((x) => (x.id === r.id ? { ...x, filter: c } : x)) })
                }}
              />
            ) : null}
            <div className="page-db__condition">
              <Select
                aria-label="Color"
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
                    {c}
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
        )
      })}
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

/** Lists a database's templates: rename, repeat interval, value editor and delete, plus creating new ones. */
export function TemplatesPanel({
  schema,
  locked,
  edit,
  onEditValues,
}: PanelProps & { readonly onEditValues?: (templateId: string) => void }) {
  return (
    <div className="page-db__templates">
      {schema.templates.length === 0 ? (
        <p className="page-db__muted">No templates yet. A template fills in a new row for you.</p>
      ) : null}
      <ul className="page-db__template-list">
        {schema.templates.map((t) => (
          <li key={t.id} className="page-db__template">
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
