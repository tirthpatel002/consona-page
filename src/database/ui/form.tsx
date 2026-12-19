import { useState } from 'react'
import {
  FORM_EDITABLE_TYPES,
  formDef,
  formDefToJson,
  submissionValues,
  visibleQuestions,
  type FormDef,
  type FormQuestion,
} from './formModel'
import type { JsonValue } from '../../editor/core/json'
import type { Property, PropertyConfigs } from '../types'
import type { ViewBodyProps } from './views'
import { Select } from './select'
import { DateInput } from './dateInput'

const newQuestionId = (): string => `q${Math.random().toString(36).slice(2, 10)}`

const optionsOf = (property: Property) => {
  const config = property.config as PropertyConfigs['select' | 'status']
  return config.options ?? []
}

/** One answer input, shaped by the property type. */
function AnswerInput({
  property,
  value,
  missing,
  onChange,
}: {
  readonly property: Property
  readonly value: JsonValue | undefined
  readonly missing: boolean
  readonly onChange: (v: JsonValue | undefined) => void
}) {
  const label = `${property.name} answer`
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
    case 'date':
      return (
        <DateInput
          className={cls}
          aria-label={label}
          value={typeof value === 'string' ? value : ''}
          onChange={(v) => onChange(v === '' ? undefined : v)}
        />
      )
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

/** Builder row for one question. */
function QuestionEditor({
  question,
  property,
  def,
  byId,
  save,
}: {
  readonly question: FormQuestion
  readonly property: Property
  readonly def: FormDef
  readonly byId: ReadonlyMap<string, Property>
  readonly save: (def: FormDef) => void
}) {
  const patch = (changes: Partial<FormQuestion>) => {
    save({ ...def, questions: def.questions.map((q) => (q.id === question.id ? { ...q, ...changes } : q)) })
  }
  const earlier = def.questions.filter((q) => q.id !== question.id)
  const showIf = question.showIf
  const showIfSource = showIf ? earlier.find((q) => q.id === showIf.question) : undefined
  const showIfProperty = showIfSource ? byId.get(showIfSource.property) : undefined
  const showIfOptions = showIfProperty ? optionsOf(showIfProperty) : []
  return (
    <div className="page-db__form-q">
      <div className="page-db__form-q-head">
        <strong>{property.name}</strong>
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
                .map((q) => (q.showIf?.question === question.id ? { ...q, showIf: undefined } : q)),
            })
          }
        >
          Remove
        </button>
      </div>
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
      <span className="page-db__form-showif">
        <Select
          aria-label={`${property.name} show-if question`}
          value={showIf?.question ?? ''}
          onChange={(e) => {
            const q = e.currentTarget.value
            patch(q === '' ? { showIf: undefined } : { showIf: { question: q, equals: '' } })
          }}
        >
          <option value="">Always show</option>
          {earlier.map((q) => (
            <option key={q.id} value={q.id}>
              {`Show if ${byId.get(q.property)?.name ?? 'another answer'} matches`}
            </option>
          ))}
        </Select>
        {showIf ? (
          showIfOptions.length > 0 ? (
            <Select
              aria-label={`${property.name} show-if value`}
              value={typeof showIf.equals === 'string' ? showIf.equals : ''}
              onChange={(e) => patch({ showIf: { question: showIf.question, equals: e.currentTarget.value } })}
            >
              <option value="">Pick a value</option>
              {showIfOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          ) : (
            <input
              type="text"
              className="page-db__input"
              aria-label={`${property.name} show-if value`}
              placeholder="equals"
              defaultValue={typeof showIf.equals === 'string' ? showIf.equals : ''}
              onBlur={(e) => patch({ showIf: { question: showIf.question, equals: e.currentTarget.value } })}
            />
          )
        ) : null}
      </span>
    </div>
  )
}

/**
 * Form view: a builder bound to the database's properties (required, descriptions, submit screen, conditional
 * show-if rules) and a fill-in mode whose submissions become rows through the store. Public hosting of the form
 * URL is the host's job.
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

  if (editing && !locked) {
    return (
      <div className="page-db__form">
        <div className="page-db__cal-head">
          <button type="button" className="page-db__link-btn" onClick={() => setEditing(false)}>
            Done editing
          </button>
          <span className="page-db__muted">Questions write to properties of this database.</span>
        </div>
        {def.questions.map((q) => {
          const property = byId.get(q.property)
          return property ? (
            <QuestionEditor key={q.id} question={q} property={property} def={def} byId={byId} save={save} />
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
  return (
    <div className="page-db__form">
      {/* Both the button and the line under it are the builder talking. A reader filling the form gets the
          questions and the Submit button. */}
      {locked ? null : (
        <div className="page-db__cal-head">
          <button type="button" className="page-db__link-btn" onClick={() => setEditing(true)}>
            Edit form
          </button>
          <span className="page-db__muted">Submissions become rows in this database.</span>
        </div>
      )}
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
                {property.name}
                {q.required ? <span className="page-db__form-req">*</span> : null}
              </label>
              {q.description ? <p className="page-db__muted">{q.description}</p> : null}
              <AnswerInput
                property={property}
                value={answers[q.id]}
                missing={missing.includes(q.id)}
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
