import type { Property, PropertyType } from '../types'
import type { JsonValue } from '../../editor/core/json'

/** Property types a form can ask for. Computed and file/relation types stay out of the form builder. */
export const FORM_EDITABLE_TYPES: readonly PropertyType[] = [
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
  'place',
]

/** Show a question only when another question's answer equals this value. */
export interface FormShowIf {
  readonly question: string
  readonly equals: JsonValue
}

export interface FormQuestion {
  readonly id: string
  readonly property: string
  readonly description?: string
  readonly required?: boolean
  readonly showIf?: FormShowIf
}

/** The form definition, stored in the view's options under `form`. */
export interface FormDef {
  readonly questions: readonly FormQuestion[]
  readonly submitLabel?: string
  readonly submittedHeading?: string
  readonly submittedBody?: string
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

const parseQuestion = (raw: unknown): FormQuestion | null => {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.property !== 'string') return null
  const showIf = isRecord(raw.showIf) && typeof raw.showIf.question === 'string' ? raw.showIf : undefined
  return {
    id: raw.id,
    property: raw.property,
    ...(typeof raw.description === 'string' && raw.description !== '' ? { description: raw.description } : {}),
    ...(raw.required === true ? { required: true } : {}),
    ...(showIf ? { showIf: { question: showIf.question as string, equals: showIf.equals as JsonValue } } : {}),
  }
}

/** The stored form definition, or null when the view has none yet. */
export function parseFormDef(raw: JsonValue | undefined): FormDef | null {
  if (!isRecord(raw) || !Array.isArray(raw.questions)) return null
  const questions = raw.questions.map(parseQuestion).filter((q): q is FormQuestion => q !== null)
  return {
    questions,
    ...(typeof raw.submitLabel === 'string' && raw.submitLabel !== '' ? { submitLabel: raw.submitLabel } : {}),
    ...(typeof raw.submittedHeading === 'string' && raw.submittedHeading !== ''
      ? { submittedHeading: raw.submittedHeading }
      : {}),
    ...(typeof raw.submittedBody === 'string' && raw.submittedBody !== '' ? { submittedBody: raw.submittedBody } : {}),
  }
}

/** Default form: one question per editable property, the title required. */
export function defaultFormDef(properties: readonly Property[]): FormDef {
  return {
    questions: properties
      .filter((p) => FORM_EDITABLE_TYPES.includes(p.type))
      .map((p) => ({ id: `q_${p.id}`, property: p.id, ...(p.type === 'title' ? { required: true } : {}) })),
  }
}

/** The form for a view: the stored definition (dropping questions whose property is gone), else the default. */
export function formDef(properties: readonly Property[], options: Readonly<Record<string, JsonValue>>): FormDef {
  const stored = parseFormDef(options['form'])
  if (!stored) return defaultFormDef(properties)
  const known = new Set(properties.filter((p) => FORM_EDITABLE_TYPES.includes(p.type)).map((p) => p.id))
  return { ...stored, questions: stored.questions.filter((q) => known.has(q.property)) }
}

const same = (a: JsonValue | undefined, b: JsonValue): boolean => JSON.stringify(a ?? null) === JSON.stringify(b)

/** The definition as a JSON value for the view's options. Empty optional fields are left out. */
export function formDefToJson(def: FormDef): JsonValue {
  return {
    questions: def.questions.map((q) => ({
      id: q.id,
      property: q.property,
      ...(q.description ? { description: q.description } : {}),
      ...(q.required ? { required: true } : {}),
      ...(q.showIf ? { showIf: { question: q.showIf.question, equals: q.showIf.equals } } : {}),
    })),
    ...(def.submitLabel ? { submitLabel: def.submitLabel } : {}),
    ...(def.submittedHeading ? { submittedHeading: def.submittedHeading } : {}),
    ...(def.submittedBody ? { submittedBody: def.submittedBody } : {}),
  }
}

/** Questions to show, given current answers: conditional questions wait for their condition. */
export function visibleQuestions(
  def: FormDef,
  answers: Readonly<Record<string, JsonValue | undefined>>,
): readonly FormQuestion[] {
  const ids = new Set(def.questions.map((q) => q.id))
  return def.questions.filter(
    (q) => !q.showIf || (ids.has(q.showIf.question) && same(answers[q.showIf.question], q.showIf.equals)),
  )
}

const empty = (v: JsonValue | undefined): boolean =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)

/**
 * Turns answers (keyed by question id) into row values (keyed by property id) and lists the required questions
 * still unanswered. Hidden questions contribute nothing.
 */
export function submissionValues(
  properties: readonly Property[],
  def: FormDef,
  answers: Readonly<Record<string, JsonValue | undefined>>,
): { readonly values: Record<string, unknown>; readonly missing: readonly string[] } {
  const byId = new Map(properties.map((p) => [p.id, p]))
  const values: Record<string, unknown> = {}
  const missing: string[] = []
  for (const q of visibleQuestions(def, answers)) {
    const property = byId.get(q.property)
    if (!property) continue
    const raw = answers[q.id]
    if (empty(raw)) {
      if (q.required) missing.push(q.id)
      continue
    }
    if (property.type === 'place' && typeof raw === 'string') values[property.id] = { name: raw }
    else if (property.type === 'date' && typeof raw === 'string') values[property.id] = { start: raw }
    else values[property.id] = raw
  }
  return { values, missing }
}
