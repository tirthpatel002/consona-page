import { useRef, useState } from 'react'
import { isHttpUrl, isSafeMediaDataUrl } from '../properties'
import {
  FORM_EDITABLE_TYPES,
  FORM_SHOW_IF_OPS,
  formDef,
  formDefToJson,
  normalizeShowIf,
  stripShowIfTarget,
  submissionValues,
  visibleQuestions,
  type FormDef,
  type FormQuestion,
  type FormShowIfCondition,
  type FormShowIfOp,
} from './formModel'
import type { JsonValue } from '../../editor/core/json'
import { COLORS, type Color, type FileValue, type Property, type PropertyConfigs } from '../types'
import type { RelationOption } from './cells'
import type { ViewBodyProps } from './views'
import { Select } from './select'
import { DateInput } from './dateInput'

const newQuestionId = (): string => `q${Math.random().toString(36).slice(2, 10)}`

const optionsOf = (property: Property) => {
  if (property.type === 'select' || property.type === 'status' || property.type === 'multi_select') {
    return (property.config as PropertyConfigs['select' | 'status']).options ?? []
  }
  return []
}

const SHOW_IF_OP_LABEL: Record<FormShowIfOp, string> = {
  equals: 'equals',
  not_equals: 'does not equal',
  contains: 'contains',
  is_empty: 'is empty',
  is_not_empty: 'is not empty',
}

/** One answer input, shaped by the property type. */
function AnswerInput({
  question,
  property,
  value,
  missing,
  relationOptions = [],
  onChange,
}: {
  readonly question: FormQuestion
  readonly property: Property
  readonly value: JsonValue | undefined
  readonly missing: boolean
  readonly relationOptions?: readonly RelationOption[]
  readonly onChange: (v: JsonValue | undefined) => void
}) {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [linkDraft, setLinkDraft] = useState('')
  const label = `${question.label ?? property.name} answer`
  const cls = missing ? 'page-db__input page-db__input--missing' : 'page-db__input'
  switch (property.type) {
    case 'checkbox':
      return (
        <input
          type="checkbox"
          aria-label={label}
          checked={value === true}
          onChange={(e) => onChange(e.currentTarget.checked)}
        />
      )
    case 'number':
      return (
        <input
          type="number"
          className={cls}
          aria-label={label}
          value={typeof value === 'number' ? String(value) : ''}
          onChange={(e) => {
            const raw = e.currentTarget.value
            onChange(raw === '' ? undefined : Number(raw))
          }}
        />
      )
    case 'select':
    case 'status':
      return (
        <Select
          className={cls}
          aria-label={label}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.currentTarget.value === '' ? undefined : e.currentTarget.value)}
        >
          <option value="">Select an option</option>
          {optionsOf(property).map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
      )
    case 'multi_select': {
      const picked = Array.isArray(value) ? value : []
      return (
        <span className="page-db__form-multi">
          {optionsOf(property).map((o) => (
            <label key={o.id} className="page-db__field">
              <input
                type="checkbox"
                aria-label={`${label}: ${o.name}`}
                checked={picked.includes(o.id)}
                onChange={(e) => {
                  const next = e.currentTarget.checked ? [...picked, o.id] : picked.filter((x) => x !== o.id)
                  onChange(next.length === 0 ? undefined : next)
                }}
              />
              <span>{o.name}</span>
            </label>
          ))}
        </span>
      )
    }
    case 'person': {
      const picked = Array.isArray(value) ? value : []
      return (
        <span className="page-db__form-multi">
          {property.config.people.length === 0 ? (
            <span className="page-db__muted">No people configured on this property.</span>
          ) : (
            property.config.people.map((person) => (
              <label key={person.id} className="page-db__field">
                <input
                  type="checkbox"
                  aria-label={`${label}: ${person.name}`}
                  checked={picked.includes(person.id)}
                  onChange={(e) => {
                    const next = e.currentTarget.checked
                      ? [...picked, person.id]
                      : picked.filter((x) => x !== person.id)
                    onChange(next.length === 0 ? undefined : next)
                  }}
                />
                <span>{person.name}</span>
              </label>
            ))
          )}
        </span>
      )
    }
    case 'relation': {
      const picked = Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []
      const limitOne = property.config.limitOne
      return (
        <span className="page-db__form-multi">
          {relationOptions.length === 0 ? (
            <span className="page-db__muted">No related pages available.</span>
          ) : (
            relationOptions.map((opt) => (
              <label key={opt.id} className="page-db__field">
                <input
                  type={limitOne ? 'radio' : 'checkbox'}
                  name={limitOne ? `rel_${question.id}` : undefined}
                  aria-label={`${label}: ${opt.title || 'Untitled'}`}
                  checked={picked.includes(opt.id)}
                  onChange={(e) => {
                    if (limitOne) {
                      onChange(e.currentTarget.checked ? [opt.id] : undefined)
                    } else {
                      const next = e.currentTarget.checked ? [...picked, opt.id] : picked.filter((x) => x !== opt.id)
                      onChange(next.length === 0 ? undefined : next)
                    }
                  }}
                />
                <span>{opt.title || 'Untitled'}</span>
              </label>
            ))
          )}
        </span>
      )
    }
    case 'files': {
      const list = Array.isArray(value) ? (value as unknown as readonly FileValue[]) : []
      return (
        <div className="page-db__form-files">
          {list.map((f, i) => (
            <span key={`${f.name}-${String(i)}`} className="page-db__chip page-db__chip--default">
              <span>{f.name}</span>
              <button
                type="button"
                className="page-db__chip-x"
                aria-label={`Remove ${f.name}`}
                onClick={() => {
                  const next = list.filter((_, j) => j !== i)
                  onChange(next.length > 0 ? (next as unknown as JsonValue) : undefined)
                }}
              >
                ×
              </button>
            </span>
          ))}
          <div className="page-db__form-files-add">
            <input
              ref={fileRef}
              type="file"
              hidden
              aria-label={`Upload file for ${label}`}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0]
                if (!file || file.size > 2 * 1024 * 1024) return
                const reader = new FileReader()
                reader.onload = () => {
                  const url = String(reader.result ?? '')
                  if (!isSafeMediaDataUrl(url)) return
                  const next = [...list, { name: file.name, ...(file.type ? { type: file.type } : {}), url }]
                  onChange(next as unknown as JsonValue)
                }
                reader.readAsDataURL(file)
                e.currentTarget.value = ''
              }}
            />
            <button type="button" className="page-db__btn" onClick={() => fileRef.current?.click()}>
              Upload file
            </button>
            <input
              type="url"
              className="page-db__input"
              aria-label={`${label} link`}
              placeholder="Or paste https:// file URL"
              value={linkDraft}
              onChange={(e) => setLinkDraft(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                const trimmed = linkDraft.trim()
                if (!isHttpUrl(trimmed)) return
                const next = [...list, { name: trimmed, url: trimmed }]
                onChange(next as unknown as JsonValue)
                setLinkDraft('')
              }}
            />
          </div>
        </div>
      )
    }
    case 'date': {
      const withTime = question.includeTime === true || property.config.includeTime
      const isRange = question.dateRange === true
      const startVal =
        typeof value === 'string'
          ? value
          : value && typeof value === 'object' && !Array.isArray(value) && typeof value.start === 'string'
            ? value.start
            : ''
      const endVal =
        value && typeof value === 'object' && !Array.isArray(value) && typeof value.end === 'string' ? value.end : ''
      if (isRange) {
        return (
          <span className="page-db__date">
            <DateInput
              className={cls}
              aria-label={`${label} start`}
              withTime={withTime}
              value={startVal}
              onChange={(v) => {
                if (!v) onChange(undefined)
                else onChange({ start: v, ...(endVal ? { end: endVal } : {}) })
              }}
            />
            <span className="page-db__date-arrow" aria-hidden="true">
              →
            </span>
            <DateInput
              className={cls}
              aria-label={`${label} end`}
              withTime={withTime}
              value={endVal}
              onChange={(v) => {
                if (!startVal) return
                onChange(v ? { start: startVal, end: v } : { start: startVal })
              }}
            />
          </span>
        )
      }
      return (
        <DateInput
          className={cls}
          aria-label={label}
          withTime={withTime}
          value={startVal}
          onChange={(v) => onChange(v === '' ? undefined : v)}
        />
      )
    }
    default:
      return (
        <input
          type="text"
          className={cls}
          aria-label={label}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.currentTarget.value === '' ? undefined : e.currentTarget.value)}
        />
      )
  }
}

/** Builder row for one question: reorder, custom label, required, description, date options, multi-condition showIf. */
function QuestionEditor({
  question,
  index,
  total,
  property,
  def,
  byId,
  save,
  onMove,
}: {
  readonly question: FormQuestion
  readonly index: number
  readonly total: number
  readonly property: Property
  readonly def: FormDef
  readonly byId: ReadonlyMap<string, Property>
  readonly save: (def: FormDef) => void
  readonly onMove: (from: number, to: number) => void
}) {
  const patch = (changes: Partial<FormQuestion>) => {
    save({ ...def, questions: def.questions.map((q) => (q.id === question.id ? { ...q, ...changes } : q)) })
  }
  const earlier = def.questions.filter((q) => q.id !== question.id)
  const normalized = normalizeShowIf(question.showIf)
  const conditions = normalized?.conditions ?? []
  const match = normalized?.match ?? 'and'

  const setConditions = (nextMatch: 'and' | 'or', nextConds: readonly FormShowIfCondition[]) => {
    patch(nextConds.length === 0 ? { showIf: undefined } : { showIf: { match: nextMatch, conditions: nextConds } })
  }

  return (
    <div
      className="page-db__form-q"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', String(index))
        e.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const from = Number(e.dataTransfer.getData('text/plain'))
        if (Number.isInteger(from) && from !== index) onMove(from, index)
      }}
    >
      <div className="page-db__form-q-head">
        <strong>{property.name}</strong>
        <span className="page-db__form-q-order">
          <button
            type="button"
            className="page-db__icon-btn"
            aria-label={`Move ${property.name} question up`}
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="page-db__icon-btn"
            aria-label={`Move ${property.name} question down`}
            disabled={index === total - 1}
            onClick={() => onMove(index, index + 1)}
          >
            ↓
          </button>
        </span>
        <label className="page-db__field">
          <input
            type="checkbox"
            aria-label={`${property.name} required`}
            checked={question.required === true}
            onChange={(e) => patch(e.currentTarget.checked ? { required: true } : { required: undefined })}
          />
          <span>Required</span>
        </label>
        <button
          type="button"
          className="page-db__link-btn"
          aria-label={`Remove ${property.name} question`}
          onClick={() =>
            save({
              ...def,
              questions: def.questions
                .filter((q) => q.id !== question.id)
                .map((q) => ({ ...q, showIf: stripShowIfTarget(q.showIf, question.id) })),
            })
          }
        >
          Remove
        </button>
      </div>
      <input
        type="text"
        className="page-db__input"
        aria-label={`${property.name} custom label`}
        placeholder={`Custom question label (defaults to "${property.name}")`}
        defaultValue={question.label ?? ''}
        onBlur={(e) => {
          const v = e.currentTarget.value.trim()
          if (v !== (question.label ?? '')) patch(v === '' ? { label: undefined } : { label: v })
        }}
      />
      <input
        type="text"
        className="page-db__input"
        aria-label={`${property.name} description`}
        placeholder="Description (optional)"
        defaultValue={question.description ?? ''}
        onBlur={(e) => {
          const v = e.currentTarget.value.trim()
          if (v !== (question.description ?? '')) patch(v === '' ? { description: undefined } : { description: v })
        }}
      />
      {property.type === 'date' ? (
        <div className="page-db__form-date-opts">
          <label className="page-db__check">
            <input
              type="checkbox"
              aria-label={`${property.name} date range`}
              checked={question.dateRange === true}
              onChange={(e) => patch(e.currentTarget.checked ? { dateRange: true } : { dateRange: undefined })}
            />
            <span>Date range</span>
          </label>
          <label className="page-db__check">
            <input
              type="checkbox"
              aria-label={`${property.name} include time`}
              checked={question.includeTime === true}
              onChange={(e) => patch(e.currentTarget.checked ? { includeTime: true } : { includeTime: undefined })}
            />
            <span>Include time</span>
          </label>
        </div>
      ) : null}

      <div className="page-db__form-showif-block">
        {conditions.length > 1 ? (
          <Select
            aria-label={`${property.name} show-if match mode`}
            value={match}
            onChange={(e) => setConditions(e.currentTarget.value as 'and' | 'or', conditions)}
          >
            <option value="and">Show when ALL conditions match (AND)</option>
            <option value="or">Show when ANY condition matches (OR)</option>
          </Select>
        ) : null}
        {conditions.map((cond, ci) => {
          const srcQ = earlier.find((q) => q.id === cond.question)
          const srcProp = srcQ ? byId.get(srcQ.property) : undefined
          const srcOpts = srcProp ? optionsOf(srcProp) : []
          const needsVal = cond.op !== 'is_empty' && cond.op !== 'is_not_empty'
          return (
            <span key={ci} className="page-db__form-showif">
              <Select
                aria-label={`${property.name} show-if question ${String(ci + 1)}`}
                value={cond.question}
                onChange={(e) =>
                  setConditions(
                    match,
                    conditions.map((x, j) => (j === ci ? { ...x, question: e.currentTarget.value, value: '' } : x)),
                  )
                }
              >
                {earlier.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label || byId.get(q.property)?.name || 'Another question'}
                  </option>
                ))}
              </Select>
              <Select
                aria-label={`${property.name} show-if operator ${String(ci + 1)}`}
                value={cond.op}
                onChange={(e) =>
                  setConditions(
                    match,
                    conditions.map((x, j) => (j === ci ? { ...x, op: e.currentTarget.value as FormShowIfOp } : x)),
                  )
                }
              >
                {FORM_SHOW_IF_OPS.map((op) => (
                  <option key={op} value={op}>
                    {SHOW_IF_OP_LABEL[op]}
                  </option>
                ))}
              </Select>
              {needsVal ? (
                srcOpts.length > 0 ? (
                  <Select
                    aria-label={`${property.name} show-if value ${String(ci + 1)}`}
                    value={typeof cond.value === 'string' ? cond.value : ''}
                    onChange={(e) =>
                      setConditions(
                        match,
                        conditions.map((x, j) => (j === ci ? { ...x, value: e.currentTarget.value } : x)),
                      )
                    }
                  >
                    <option value="">Pick a value</option>
                    {srcOpts.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <input
                    type="text"
                    className="page-db__input"
                    aria-label={`${property.name} show-if value ${String(ci + 1)}`}
                    placeholder="value"
                    defaultValue={cond.value === undefined || cond.value === null ? '' : String(cond.value)}
                    onBlur={(e) =>
                      setConditions(
                        match,
                        conditions.map((x, j) => (j === ci ? { ...x, value: e.currentTarget.value } : x)),
                      )
                    }
                  />
                )
              ) : null}
              <button
                type="button"
                className="page-db__icon-btn"
                aria-label={`Remove condition ${String(ci + 1)} for ${property.name}`}
                onClick={() =>
                  setConditions(
                    match,
                    conditions.filter((_, j) => j !== ci),
                  )
                }
              >
                ×
              </button>
            </span>
          )
        })}
        {earlier.length > 0 ? (
          <button
            type="button"
            className="page-db__link-btn"
            onClick={() => {
              const first = earlier[0]
              if (first) setConditions(match, [...conditions, { question: first.id, op: 'equals', value: '' }])
            }}
          >
            + Add condition
          </button>
        ) : null}
      </div>
    </div>
  )
}

/**
 * Form view: customizable header, builder bound to database properties (reorder, custom labels,
 * files/person/relation, date ranges, multi-condition AND/OR show-if rules), and submission flow.
 */
export function FormView(props: ViewBodyProps) {
  const { view, schema, locked } = props
  const def = formDef(schema.properties, view.options)
  const [editing, setEditing] = useState(false)
  const [answers, setAnswers] = useState<Readonly<Record<string, JsonValue | undefined>>>({})
  const [missing, setMissing] = useState<readonly string[]>([])
  const [sent, setSent] = useState(false)
  const byId = new Map(schema.properties.map((p) => [p.id, p]))
  const save = (next: FormDef) => {
    props.onViewOptions?.({ ...view.options, form: formDefToJson(next) })
  }
  const editable = schema.properties.filter((p) => FORM_EDITABLE_TYPES.includes(p.type))
  const unused = editable.filter((p) => !def.questions.some((q) => q.property === p.id))
  const moveQuestion = (from: number, to: number) => {
    if (to < 0 || to >= def.questions.length || from === to) return
    const next = [...def.questions]
    const [moved] = next.splice(from, 1)
    if (moved) next.splice(to, 0, moved)
    save({ ...def, questions: next })
  }

  if (editing && !locked) {
    return (
      <div className="page-db__form">
        <div className="page-db__cal-head">
          <button type="button" className="page-db__link-btn" onClick={() => setEditing(false)}>
            Done editing
          </button>
          <span className="page-db__muted">Questions write to properties of this database.</span>
        </div>
        <div className="page-db__form-q">
          <div className="page-db__section">Form header</div>
          <div className="page-db__form-header-edit">
            <input
              type="text"
              className="page-db__input page-db__template-icon"
              aria-label="Form header icon"
              placeholder="📋"
              maxLength={4}
              defaultValue={def.icon ?? ''}
              onBlur={(e) => {
                const v = e.currentTarget.value.trim()
                if (v !== (def.icon ?? '')) save({ ...def, icon: v === '' ? undefined : v })
              }}
            />
            <input
              type="text"
              className="page-db__input"
              aria-label="Form header title"
              placeholder="Form title (optional)"
              defaultValue={def.title ?? ''}
              onBlur={(e) => {
                const v = e.currentTarget.value.trim()
                if (v !== (def.title ?? '')) save({ ...def, title: v === '' ? undefined : v })
              }}
            />
            <Select
              aria-label="Form cover tint"
              value={def.coverColor ?? ''}
              onChange={(e) => {
                const v = e.currentTarget.value
                save({ ...def, coverColor: v === '' ? undefined : (v as Color) })
              }}
            >
              <option value="">No cover tint</option>
              {COLORS.filter((c) => c !== 'default').map((c) => (
                <option key={c} value={c}>
                  Cover: {c}
                </option>
              ))}
            </Select>
          </div>
          <input
            type="text"
            className="page-db__input"
            aria-label="Form intro description"
            placeholder="Intro description (optional)"
            defaultValue={def.description ?? ''}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim()
              if (v !== (def.description ?? '')) save({ ...def, description: v === '' ? undefined : v })
            }}
          />
        </div>
        {def.questions.map((q, idx) => {
          const property = byId.get(q.property)
          return property ? (
            <QuestionEditor
              key={q.id}
              question={q}
              index={idx}
              total={def.questions.length}
              property={property}
              def={def}
              byId={byId}
              save={save}
              onMove={moveQuestion}
            />
          ) : null
        })}
        {unused.length > 0 ? (
          <Select
            aria-label="Add a question"
            value=""
            onChange={(e) => {
              const property = e.currentTarget.value
              if (property === '') return
              save({ ...def, questions: [...def.questions, { id: newQuestionId(), property }] })
            }}
          >
            <option value="">Add a question…</option>
            {unused.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        ) : null}
        <div className="page-db__form-q">
          <input
            type="text"
            className="page-db__input"
            aria-label="Submit button label"
            placeholder="Submit"
            defaultValue={def.submitLabel ?? ''}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim()
              if (v !== (def.submitLabel ?? '')) save({ ...def, submitLabel: v === '' ? undefined : v })
            }}
          />
          <input
            type="text"
            className="page-db__input"
            aria-label="Submitted heading"
            placeholder="Submitted screen heading"
            defaultValue={def.submittedHeading ?? ''}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim()
              if (v !== (def.submittedHeading ?? '')) save({ ...def, submittedHeading: v === '' ? undefined : v })
            }}
          />
          <input
            type="text"
            className="page-db__input"
            aria-label="Submitted message"
            placeholder="Submitted screen message"
            defaultValue={def.submittedBody ?? ''}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim()
              if (v !== (def.submittedBody ?? '')) save({ ...def, submittedBody: v === '' ? undefined : v })
            }}
          />
        </div>
      </div>
    )
  }

  if (sent) {
    return (
      <div className="page-db__form page-db__form-sent">
        <h3>{def.submittedHeading ?? 'Response submitted'}</h3>
        <p className="page-db__muted">{def.submittedBody ?? 'Your response was recorded.'}</p>
        <button
          type="button"
          className="page-db__link-btn"
          onClick={() => {
            setAnswers({})
            setMissing([])
            setSent(false)
          }}
        >
          Submit another response
        </button>
      </div>
    )
  }

  const shown = visibleQuestions(def, answers)
  const hasHeader = Boolean(def.icon || def.coverColor || def.title || def.description)
  return (
    <div className="page-db__form">
      {locked ? null : (
        <div className="page-db__cal-head">
          <button type="button" className="page-db__link-btn" onClick={() => setEditing(true)}>
            Edit form
          </button>
          <span className="page-db__muted">Submissions become rows in this database.</span>
        </div>
      )}
      {hasHeader ? (
        <header className={`page-db__form-hero${def.coverColor ? ` page-db__tint--${def.coverColor}` : ''}`}>
          {def.icon ? (
            <span className="page-db__form-hero-icon" aria-hidden="true">
              {def.icon}
            </span>
          ) : null}
          {def.title ? <h3 className="page-db__form-hero-title">{def.title}</h3> : null}
          {def.description ? <p className="page-db__form-hero-desc page-db__muted">{def.description}</p> : null}
        </header>
      ) : null}
      <form
        aria-label="Form"
        onSubmit={(e) => {
          e.preventDefault()
          if (locked) return
          const out = submissionValues(schema.properties, def, answers)
          if (out.missing.length > 0) {
            setMissing(out.missing)
            return
          }
          if (!props.onAddRowValues) return
          void Promise.resolve(props.onAddRowValues(out.values)).then((ok) => {
            if (ok !== false) setSent(true)
          })
        }}
      >
        {shown.map((q) => {
          const property = byId.get(q.property)
          if (!property) return null
          return (
            <div key={q.id} className="page-db__form-q page-db__form-q--answer">
              <label className="page-db__form-label">
                {q.label ?? property.name}
                {q.required ? <span className="page-db__form-req">*</span> : null}
              </label>
              {q.description ? <p className="page-db__muted">{q.description}</p> : null}
              <AnswerInput
                question={q}
                property={property}
                value={answers[q.id]}
                missing={missing.includes(q.id)}
                relationOptions={props.candidates?.[property.id] ?? []}
                onChange={(v) => {
                  setAnswers({ ...answers, [q.id]: v })
                  if (missing.includes(q.id)) setMissing(missing.filter((id) => id !== q.id))
                }}
              />
            </div>
          )
        })}
        <button type="submit" className="page-db__form-submit" disabled={locked}>
          {def.submitLabel ?? 'Submit'}
        </button>
      </form>
    </div>
  )
}
