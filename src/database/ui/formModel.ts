import { COLORS, type Color, type PersonValue, type Property, type PropertyType } from '../types'
import type { JsonValue } from '../../editor/core/json'

/** Property types a form can ask for. */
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
  'files',
  'person',
  'relation',
]

export type FormShowIfOp = 'equals' | 'not_equals' | 'contains' | 'is_empty' | 'is_not_empty'

export const FORM_SHOW_IF_OPS: readonly FormShowIfOp[] = [
  'equals',
  'not_equals',
  'contains',
  'is_empty',
  'is_not_empty',
]

export interface FormShowIfCondition {
  readonly question: string
  readonly op: FormShowIfOp
  readonly value?: JsonValue
}

/** Legacy single equality rule OR multi-condition AND/OR rule. */
export type FormShowIf =
  | { readonly question: string; readonly equals: JsonValue }
  | { readonly match: 'and' | 'or'; readonly conditions: readonly FormShowIfCondition[] }

export interface FormQuestion {
  readonly id: string
  readonly property: string
  /** Custom prompt label shown to respondents; falls back to the property name. */
  readonly label?: string
  readonly description?: string
  readonly required?: boolean
  readonly dateRange?: boolean
  readonly includeTime?: boolean
  readonly showIf?: FormShowIf
}

/** The form definition, stored in the view's options under `form`. */
export interface FormDef {
  readonly questions: readonly FormQuestion[]
  readonly icon?: string
  readonly coverColor?: Color
  readonly title?: string
  readonly description?: string
  readonly submitLabel?: string
  readonly submittedHeading?: string
  readonly submittedBody?: string
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const parseShowIf = (raw: unknown): FormShowIf | undefined => {
  if (!isRecord(raw)) return undefined
  if (typeof raw.question === 'string' && 'equals' in raw) {
    return { question: raw.question, equals: raw.equals as JsonValue }
  }
  if ((raw.match === 'and' || raw.match === 'or') && Array.isArray(raw.conditions)) {
    const conditions: FormShowIfCondition[] = []
    for (const c of raw.conditions) {
      if (!isRecord(c) || typeof c.question !== 'string') continue
      const op =
        typeof c.op === 'string' && (FORM_SHOW_IF_OPS as readonly string[]).includes(c.op)
          ? (c.op as FormShowIfOp)
          : 'equals'
      conditions.push({
        question: c.question,
        op,
        ...(c.value !== undefined ? { value: c.value as JsonValue } : {}),
      })
    }
    if (conditions.length > 0) return { match: raw.match, conditions }
  }
  return undefined
}

/** Normalizes any legacy or multi-condition showIf rule into `{ match, conditions }`. */
export function normalizeShowIf(
  showIf: FormShowIf | undefined,
): { readonly match: 'and' | 'or'; readonly conditions: readonly FormShowIfCondition[] } | null {
  if (!showIf) return null
  if ('conditions' in showIf) return showIf
  return { match: 'and', conditions: [{ question: showIf.question, op: 'equals', value: showIf.equals }] }
}

const parseQuestion = (raw: unknown): FormQuestion | null => {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.property !== 'string') return null
  const showIf = parseShowIf(raw.showIf)
  return {
    id: raw.id,
    property: raw.property,
    ...(typeof raw.label === 'string' && raw.label !== '' ? { label: raw.label } : {}),
    ...(typeof raw.description === 'string' && raw.description !== '' ? { description: raw.description } : {}),
    ...(raw.required === true ? { required: true } : {}),
    ...(raw.dateRange === true ? { dateRange: true } : {}),
    ...(raw.includeTime === true ? { includeTime: true } : {}),
    ...(showIf ? { showIf } : {}),
  }
}

/** The stored form definition, or null when the view has none yet. */
export function parseFormDef(raw: JsonValue | undefined): FormDef | null {
  if (!isRecord(raw) || !Array.isArray(raw.questions)) return null
  const questions = raw.questions.map(parseQuestion).filter((q): q is FormQuestion => q !== null)
  return {
    questions,
    ...(typeof raw.icon === 'string' && raw.icon !== '' ? { icon: raw.icon } : {}),
    ...(typeof raw.coverColor === 'string' && (COLORS as readonly string[]).includes(raw.coverColor)
      ? { coverColor: raw.coverColor as Color }
      : {}),
    ...(typeof raw.title === 'string' && raw.title !== '' ? { title: raw.title } : {}),
    ...(typeof raw.description === 'string' && raw.description !== '' ? { description: raw.description } : {}),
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

const same = (a: JsonValue | undefined, b: JsonValue | undefined): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const empty = (v: JsonValue | undefined): boolean =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)

function evalCondition(cond: FormShowIfCondition, answers: Readonly<Record<string, JsonValue | undefined>>): boolean {
  const actual = answers[cond.question]
  switch (cond.op) {
    case 'is_empty':
      return empty(actual)
    case 'is_not_empty':
      return !empty(actual)
    case 'equals':
      return same(actual, cond.value) || String(actual ?? '') === String(cond.value ?? '')
    case 'not_equals':
      return !same(actual, cond.value) && String(actual ?? '') !== String(cond.value ?? '')
    case 'contains': {
      if (Array.isArray(actual)) return actual.some((item) => same(item, cond.value))
      const needle = String(cond.value ?? '').toLowerCase()
      return (
        needle !== '' &&
        String(actual ?? '')
          .toLowerCase()
          .includes(needle)
      )
    }
  }
}

const showIfToJson = (showIf: FormShowIf): JsonValue => {
  if ('conditions' in showIf) {
    return {
      match: showIf.match,
      conditions: showIf.conditions.map((c) => ({
        question: c.question,
        op: c.op,
        ...(c.value !== undefined ? { value: c.value } : {}),
      })),
    }
  }
  return { question: showIf.question, equals: showIf.equals }
}

/** The definition as a JSON value for the view's options. Empty optional fields are left out. */
export function formDefToJson(def: FormDef): JsonValue {
  return {
    questions: def.questions.map((q) => ({
      id: q.id,
      property: q.property,
      ...(q.label ? { label: q.label } : {}),
      ...(q.description ? { description: q.description } : {}),
      ...(q.required ? { required: true } : {}),
      ...(q.dateRange ? { dateRange: true } : {}),
      ...(q.includeTime ? { includeTime: true } : {}),
      ...(q.showIf ? { showIf: showIfToJson(q.showIf) } : {}),
    })),
    ...(def.icon ? { icon: def.icon } : {}),
    ...(def.coverColor ? { coverColor: def.coverColor } : {}),
    ...(def.title ? { title: def.title } : {}),
    ...(def.description ? { description: def.description } : {}),
    ...(def.submitLabel ? { submitLabel: def.submitLabel } : {}),
    ...(def.submittedHeading ? { submittedHeading: def.submittedHeading } : {}),
    ...(def.submittedBody ? { submittedBody: def.submittedBody } : {}),
  }
}

/** Questions to show, given current answers: conditional questions wait for their conditions. */
export function visibleQuestions(
  def: FormDef,
  answers: Readonly<Record<string, JsonValue | undefined>>,
): readonly FormQuestion[] {
  const ids = new Set(def.questions.map((q) => q.id))
  return def.questions.filter((q) => {
    const rule = normalizeShowIf(q.showIf)
    if (!rule || rule.conditions.length === 0) return true
    const valid = rule.conditions.filter((c) => ids.has(c.question))
    if (valid.length === 0) return true
    return rule.match === 'or'
      ? valid.some((c) => evalCondition(c, answers))
      : valid.every((c) => evalCondition(c, answers))
  })
}

/** Removes any showIf conditions referencing `removedId`, clearing `showIf` when none remain. */
export function stripShowIfTarget(showIf: FormShowIf | undefined, removedId: string): FormShowIf | undefined {
  if (!showIf) return undefined
  if ('question' in showIf) return showIf.question === removedId ? undefined : showIf
  const kept = showIf.conditions.filter((c) => c.question !== removedId)
  return kept.length > 0 ? { match: showIf.match, conditions: kept } : undefined
}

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
    else if (property.type === 'date') {
      if (typeof raw === 'string') values[property.id] = { start: raw }
      else if (isRecord(raw) && typeof raw.start === 'string' && raw.start !== '') {
        values[property.id] = {
          start: raw.start,
          ...(typeof raw.end === 'string' && raw.end !== '' ? { end: raw.end } : {}),
        }
      } else if (q.required) {
        missing.push(q.id)
      }
    } else if (property.type === 'person' && Array.isArray(raw)) {
      const pickedIds = raw.filter((x): x is string => typeof x === 'string')
      const people: PersonValue[] = property.config.people.filter((p) => pickedIds.includes(p.id))
      if (people.length > 0) values[property.id] = people
      else if (q.required) missing.push(q.id)
    } else {
      values[property.id] = raw
    }
  }
  return { values, missing }
}
