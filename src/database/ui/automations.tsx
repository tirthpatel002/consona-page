import { Play, Plus, Trash2, Zap } from 'lucide-react'
import { useState } from 'react'
import type { DatabaseStep } from '../engine'
import {
  REPEAT_INTERVALS,
  type ActionStep,
  type Automation,
  type AutomationTrigger,
  type DatabaseSchema,
  type Property,
  type RepeatInterval,
} from '../types'
import type { JsonValue } from '../../editor/core/json'
import { Select } from './select'

export interface ActionLinkTarget {
  readonly id: string
  readonly title: string
  readonly properties: readonly { readonly id: string; readonly name: string }[]
}

const ACTION_KINDS = [
  { value: 'editThisRow', label: 'Edit this row' },
  { value: 'addRowTo', label: 'Add row to database' },
  { value: 'editRowsIn', label: 'Edit rows in database' },
  { value: 'openThisPage', label: 'Open this page' },
  { value: 'openUrl', label: 'Open URL' },
  { value: 'external', label: 'Run external action' },
] as const

const defaultStep = (
  kind: ActionStep['do'],
  schema: DatabaseSchema,
  databases: readonly ActionLinkTarget[],
): ActionStep => {
  const firstProp = schema.properties.find((p) => p.type !== 'title' && p.type !== 'button') ?? schema.properties[0]
  const firstDb = databases[0]?.id ?? ''
  switch (kind) {
    case 'editThisRow':
      return { do: 'editThisRow', values: firstProp ? { [firstProp.id]: '' } : {} }
    case 'addRowTo':
      return { do: 'addRowTo', database: firstDb, values: { title: '' } }
    case 'editRowsIn':
      return { do: 'editRowsIn', database: firstDb, values: {} }
    case 'openThisPage':
      return { do: 'openThisPage' }
    case 'openUrl':
      return { do: 'openUrl', url: 'https://' }
    case 'external':
      return { do: 'external', name: '' }
  }
}

/** Shared multi-step action editor used by both Button property configuration and the Automation Builder. */
export function ActionStepsEditor({
  steps,
  schema,
  databases = [],
  disabled = false,
  onChange,
}: {
  readonly steps: readonly ActionStep[]
  readonly schema: DatabaseSchema
  readonly databases?: readonly ActionLinkTarget[]
  readonly disabled?: boolean
  readonly onChange: (next: readonly ActionStep[]) => void
}) {
  const editableProps = schema.properties.filter(
    (p) =>
      p.type !== 'created_time' &&
      p.type !== 'last_edited_time' &&
      p.type !== 'created_by' &&
      p.type !== 'last_edited_by' &&
      p.type !== 'unique_id' &&
      p.type !== 'formula' &&
      p.type !== 'rollup' &&
      p.type !== 'button',
  )

  const updateAt = (index: number, next: ActionStep) => {
    onChange(steps.map((s, i) => (i === index ? next : s)))
  }
  const removeAt = (index: number) => {
    onChange(steps.filter((_, i) => i !== index))
  }

  return (
    <div className="page-db__action-steps">
      {steps.map((step, index) => (
        <div key={index} className="page-db__action-step">
          <div className="page-db__action-step-head">
            <Select
              aria-label={`Step ${String(index + 1)} action type`}
              disabled={disabled}
              value={step.do}
              onChange={(e) =>
                updateAt(index, defaultStep(e.currentTarget.value as ActionStep['do'], schema, databases))
              }
            >
              {ACTION_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
            {!disabled ? (
              <button
                type="button"
                className="page-db__icon-btn"
                aria-label={`Remove step ${String(index + 1)}`}
                onClick={() => removeAt(index)}
              >
                ×
              </button>
            ) : null}
          </div>

          {step.do === 'editThisRow' ? (
            <ValueMapEditor
              values={step.values}
              properties={editableProps.map((p) => ({ id: p.id, name: p.name, property: p }))}
              disabled={disabled}
              onChange={(values) => updateAt(index, { do: 'editThisRow', values })}
            />
          ) : null}

          {step.do === 'addRowTo' || step.do === 'editRowsIn' ? (
            <div className="page-db__action-sub">
              <Select
                aria-label={`Step ${String(index + 1)} target database`}
                disabled={disabled}
                value={step.database}
                onChange={(e) => updateAt(index, { ...step, database: e.currentTarget.value })}
              >
                <option value="">Choose database…</option>
                {databases.map((db) => (
                  <option key={db.id} value={db.id}>
                    {db.title || db.id}
                  </option>
                ))}
              </Select>
              <ValueMapEditor
                values={step.values}
                properties={(databases.find((d) => d.id === step.database)?.properties ?? []).map((p) => ({
                  id: p.id,
                  name: p.name,
                }))}
                disabled={disabled}
                onChange={(values) => updateAt(index, { ...step, values })}
              />
            </div>
          ) : null}

          {step.do === 'openUrl' ? (
            <input
              type="url"
              className="page-db__input"
              aria-label={`Step ${String(index + 1)} URL`}
              placeholder="https://example.com"
              disabled={disabled}
              value={step.url}
              onChange={(e) => updateAt(index, { do: 'openUrl', url: e.currentTarget.value })}
            />
          ) : null}

          {step.do === 'external' ? (
            <input
              type="text"
              className="page-db__input"
              aria-label={`Step ${String(index + 1)} external action name`}
              placeholder="Action name (e.g. notify-slack)"
              disabled={disabled}
              value={step.name}
              onChange={(e) => updateAt(index, { ...step, name: e.currentTarget.value })}
            />
          ) : null}
        </div>
      ))}
      {!disabled ? (
        <button
          type="button"
          className="page-db__link-btn"
          onClick={() => onChange([...steps, defaultStep('editThisRow', schema, databases)])}
        >
          + Add action step
        </button>
      ) : null}
    </div>
  )
}

function ValueMapEditor({
  values,
  properties,
  disabled,
  onChange,
}: {
  readonly values: Readonly<Record<string, unknown>>
  readonly properties: readonly { readonly id: string; readonly name: string; readonly property?: Property }[]
  readonly disabled: boolean
  readonly onChange: (next: Record<string, unknown>) => void
}) {
  const entries = Object.entries(values)
  const setEntry = (oldKey: string, nextKey: string, nextVal: unknown) => {
    const out: Record<string, unknown> = {}
    for (const [k, v] of entries) {
      if (k === oldKey) out[nextKey] = nextVal
      else out[k] = v
    }
    onChange(out)
  }
  const removeKey = (key: string) => {
    onChange(Object.fromEntries(Object.entries(values).filter(([k]) => k !== key)))
  }
  return (
    <div className="page-db__valmap">
      {entries.map(([key, val]) => {
        const meta = properties.find((p) => p.id === key)
        const prop = meta?.property
        return (
          <div key={key} className="page-db__valmap-row">
            <Select
              aria-label="Target property"
              disabled={disabled}
              value={key}
              onChange={(e) => setEntry(key, e.currentTarget.value, '')}
            >
              {!meta ? <option value={key}>{key}</option> : null}
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            {prop?.type === 'checkbox' ? (
              <Select
                aria-label="Value to set"
                disabled={disabled}
                value={val === true ? 'true' : 'false'}
                onChange={(e) => setEntry(key, key, e.currentTarget.value === 'true')}
              >
                <option value="true">Checked</option>
                <option value="false">Unchecked</option>
              </Select>
            ) : prop?.type === 'select' || prop?.type === 'status' ? (
              <Select
                aria-label="Value to set"
                disabled={disabled}
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => setEntry(key, key, e.currentTarget.value)}
              >
                <option value="">Empty</option>
                {prop.config.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            ) : (
              <input
                type="text"
                className="page-db__input"
                aria-label="Value to set"
                placeholder="Value or {{ Property }}"
                disabled={disabled}
                value={val === undefined || val === null ? '' : String(val)}
                onChange={(e) => {
                  const raw = e.currentTarget.value
                  if (prop?.type === 'number' && raw !== '' && !raw.includes('{{') && Number.isFinite(Number(raw))) {
                    setEntry(key, key, Number(raw))
                  } else {
                    setEntry(key, key, raw)
                  }
                }}
              />
            )}
            {!disabled ? (
              <button
                type="button"
                className="page-db__icon-btn"
                aria-label={`Remove value for ${meta?.name ?? key}`}
                onClick={() => removeKey(key)}
              >
                ×
              </button>
            ) : null}
          </div>
        )
      })}
      {!disabled && properties.length > 0 ? (
        <button
          type="button"
          className="page-db__link-btn"
          onClick={() => {
            const unused = properties.find((p) => !(p.id in values)) ?? properties[0]
            if (unused) onChange({ ...values, [unused.id]: unused.property?.type === 'checkbox' ? true : '' })
          }}
        >
          + Set property
        </button>
      ) : null}
    </div>
  )
}

function triggerSummary(trigger: AutomationTrigger, schema: DatabaseSchema): string {
  if (trigger.type === 'rowAdded') return 'When a row is added'
  if (trigger.type === 'recurring') return `Every ${trigger.every}`
  const prop = schema.properties.find((p) => p.id === trigger.property)
  const propName = prop?.name ?? trigger.property
  if (trigger.value !== undefined) {
    let valLabel = String(trigger.value)
    if (prop && (prop.type === 'select' || prop.type === 'status')) {
      valLabel = prop.config.options.find((o) => o.id === trigger.value)?.name ?? valLabel
    }
    return `When ${propName} becomes ${valLabel}`
  }
  return `When ${propName} is edited`
}

/**
 * Database Automations builder UI: list, enable/disable, create, edit, run and delete database automations.
 */
export function AutomationsPanel({
  schema,
  locked,
  edit,
  databases = [],
  onRunAutomation,
}: {
  readonly schema: DatabaseSchema
  readonly locked: boolean
  readonly edit: (steps: readonly DatabaseStep[]) => void
  readonly databases?: readonly ActionLinkTarget[]
  readonly onRunAutomation?: (automationId: string) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [triggerType, setTriggerType] = useState<AutomationTrigger['type']>('rowAdded')
  const [triggerProp, setTriggerProp] = useState(schema.properties[0]?.id ?? '')
  const [triggerValue, setTriggerValue] = useState('')
  const [triggerEvery, setTriggerEvery] = useState<RepeatInterval>('day')
  const [steps, setSteps] = useState<readonly ActionStep[]>([])

  const buildTrigger = (): AutomationTrigger => {
    if (triggerType === 'rowAdded') return { type: 'rowAdded' }
    if (triggerType === 'recurring') return { type: 'recurring', every: triggerEvery }
    const prop = schema.properties.find((p) => p.id === triggerProp)
    let parsedValue: JsonValue | undefined
    if (triggerValue !== '') {
      if (prop?.type === 'checkbox') parsedValue = triggerValue === 'true'
      else if (prop?.type === 'number' && Number.isFinite(Number(triggerValue))) parsedValue = Number(triggerValue)
      else parsedValue = triggerValue
    }
    return {
      type: 'propertyEdited',
      property: triggerProp || (schema.properties[0]?.id ?? 'title'),
      ...(parsedValue !== undefined ? { value: parsedValue } : {}),
    }
  }

  const resetForm = () => {
    setCreating(false)
    setEditingId(null)
    setName('')
    setTriggerType('rowAdded')
    setTriggerProp(schema.properties[0]?.id ?? '')
    setTriggerValue('')
    setTriggerEvery('day')
    setSteps([])
  }

  const startEdit = (a: Automation) => {
    setCreating(false)
    setEditingId(a.id)
    setName(a.name)
    setTriggerType(a.trigger.type)
    if (a.trigger.type === 'propertyEdited') {
      setTriggerProp(a.trigger.property)
      setTriggerValue(a.trigger.value === undefined ? '' : String(a.trigger.value))
    } else if (a.trigger.type === 'recurring') {
      setTriggerEvery(a.trigger.every)
    }
    setSteps(a.action)
  }

  const selectedTriggerProp = schema.properties.find((p) => p.id === triggerProp)

  return (
    <div className="page-db__automations">
      {schema.automations.length === 0 && !creating ? (
        <p className="page-db__muted">
          No automations yet. Automate edits, new rows, or webhooks whenever records change.
        </p>
      ) : null}

      <ul className="page-db__auto-list">
        {schema.automations.map((a) => (
          <li key={a.id} className="page-db__auto-item">
            <div className="page-db__auto-row">
              <label className="page-db__auto-toggle">
                <input
                  type="checkbox"
                  aria-label={`Enable automation ${a.name}`}
                  checked={a.enabled}
                  disabled={locked}
                  onChange={(e) => {
                    edit([{ op: 'updateAutomation', id: a.id, changes: { enabled: e.currentTarget.checked } }])
                  }}
                />
                <span className="page-db__auto-info">
                  <strong>{a.name}</strong>
                  <small className="page-db__muted">
                    {triggerSummary(a.trigger, schema)} · {a.action.length}{' '}
                    {a.action.length === 1 ? 'action' : 'actions'}
                  </small>
                </span>
              </label>
              <span className="page-db__auto-actions">
                {onRunAutomation && !locked ? (
                  <button
                    type="button"
                    className="page-db__icon-btn"
                    aria-label={`Run automation ${a.name}`}
                    title="Run now"
                    onClick={() => onRunAutomation(a.id)}
                  >
                    <Play size={13} />
                  </button>
                ) : null}
                {!locked ? (
                  <button
                    type="button"
                    className="page-db__btn"
                    onClick={() => (editingId === a.id ? resetForm() : startEdit(a))}
                  >
                    {editingId === a.id ? 'Cancel' : 'Edit'}
                  </button>
                ) : null}
                {!locked ? (
                  <button
                    type="button"
                    className="page-db__icon-btn"
                    aria-label={`Delete automation ${a.name}`}
                    onClick={() => {
                      if (editingId === a.id) resetForm()
                      edit([{ op: 'removeAutomation', id: a.id }])
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </span>
            </div>
          </li>
        ))}
      </ul>

      {(creating || editingId) && !locked ? (
        <form
          className="page-db__auto-form"
          onSubmit={(e) => {
            e.preventDefault()
            const trimmed = name.trim() || 'Untitled automation'
            const trigger = buildTrigger()
            if (editingId) {
              edit([{ op: 'updateAutomation', id: editingId, changes: { name: trimmed, trigger, action: steps } }])
            } else {
              edit([{ op: 'addAutomation', name: trimmed, trigger, action: steps, enabled: true }])
            }
            resetForm()
          }}
        >
          <p className="page-db__section">{editingId ? 'Edit automation' : 'New automation'}</p>
          <input
            type="text"
            className="page-db__input"
            aria-label="Automation name"
            placeholder="Automation name"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
          />
          <label className="page-db__field">
            <span>Trigger</span>
            <Select
              aria-label="Automation trigger"
              value={triggerType}
              onChange={(e) => setTriggerType(e.currentTarget.value as AutomationTrigger['type'])}
            >
              <option value="rowAdded">Row added</option>
              <option value="propertyEdited">Property edited</option>
              <option value="recurring">Recurring schedule</option>
            </Select>
          </label>
          {triggerType === 'propertyEdited' ? (
            <>
              <label className="page-db__field">
                <span>Property</span>
                <Select
                  aria-label="Trigger property"
                  value={triggerProp}
                  onChange={(e) => {
                    setTriggerProp(e.currentTarget.value)
                    setTriggerValue('')
                  }}
                >
                  {schema.properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="page-db__field">
                <span>Matches value</span>
                {selectedTriggerProp?.type === 'select' || selectedTriggerProp?.type === 'status' ? (
                  <Select
                    aria-label="Trigger target value"
                    value={triggerValue}
                    onChange={(e) => setTriggerValue(e.currentTarget.value)}
                  >
                    <option value="">Any change</option>
                    {selectedTriggerProp.config.options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                ) : selectedTriggerProp?.type === 'checkbox' ? (
                  <Select
                    aria-label="Trigger target value"
                    value={triggerValue}
                    onChange={(e) => setTriggerValue(e.currentTarget.value)}
                  >
                    <option value="">Any change</option>
                    <option value="true">Checked</option>
                    <option value="false">Unchecked</option>
                  </Select>
                ) : (
                  <input
                    type="text"
                    className="page-db__input"
                    aria-label="Trigger target value"
                    placeholder="Any change (optional)"
                    value={triggerValue}
                    onChange={(e) => setTriggerValue(e.currentTarget.value)}
                  />
                )}
              </label>
            </>
          ) : null}
          {triggerType === 'recurring' ? (
            <label className="page-db__field">
              <span>Repeat every</span>
              <Select
                aria-label="Recurring interval"
                value={triggerEvery}
                onChange={(e) => setTriggerEvery(e.currentTarget.value as RepeatInterval)}
              >
                {REPEAT_INTERVALS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
          <div className="page-db__section">Actions</div>
          <ActionStepsEditor steps={steps} schema={schema} databases={databases} onChange={setSteps} />
          <div className="page-db__actions">
            <button type="submit" className="page-db__btn page-db__btn--primary">
              <Zap size={13} aria-hidden="true" /> {editingId ? 'Save automation' : 'Create automation'}
            </button>
            <button type="button" className="page-db__btn" onClick={resetForm}>
              Cancel
            </button>
          </div>
        </form>
      ) : !locked ? (
        <button
          type="button"
          className="page-db__btn"
          onClick={() => {
            setCreating(true)
            setEditingId(null)
            setName('')
            setSteps([defaultStep('editThisRow', schema, databases)])
          }}
        >
          <Plus size={14} aria-hidden="true" /> New automation
        </button>
      ) : null}
    </div>
  )
}
