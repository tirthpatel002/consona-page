import { describe, expect, it } from 'vitest'
import { defaultFormDef, formDef, parseFormDef, submissionValues, visibleQuestions } from './formModel'
import type { Property } from '../types'
import type { JsonValue } from '../../editor/core/json'

const props = [
  { id: 'title', name: 'Name', type: 'title', config: {} },
  { id: 's', name: 'Size', type: 'select', config: { options: [{ id: 's1', name: 'Small', color: 'default' }] } },
  { id: 'n', name: 'Count', type: 'number', config: { format: 'number', showAs: 'number', divideBy: 100 } },
  { id: 'f', name: 'Formula', type: 'formula', config: { expression: '1', resultType: 'number' } },
  { id: 'p', name: 'Place', type: 'place', config: {} },
] as unknown as readonly Property[]

describe('formModel', () => {
  it('defaults to one question per editable property with the title required', () => {
    const def = defaultFormDef(props)
    expect(def.questions.map((q) => q.property)).toEqual(['title', 's', 'n', 'p'])
    expect(def.questions[0]).toMatchObject({ required: true })
  })

  it('parses a stored definition and drops questions for missing properties', () => {
    const stored = {
      form: {
        questions: [
          { id: 'a', property: 's', description: 'Pick one', required: true },
          { id: 'b', property: 'gone' },
        ],
        submitLabel: 'Send',
      },
    } as unknown as Record<string, JsonValue>
    const def = formDef(props, stored)
    expect(def.questions.map((q) => q.id)).toEqual(['a'])
    expect(def.submitLabel).toBe('Send')
    expect(parseFormDef(undefined)).toBeNull()
  })

  it('applies show-if rules to visibility and submission', () => {
    const def = formDef(props, {
      form: {
        questions: [
          { id: 'a', property: 's' },
          { id: 'b', property: 'n', required: true, showIf: { question: 'a', equals: 's1' } },
        ],
      },
    } as unknown as Record<string, JsonValue>)
    expect(visibleQuestions(def, {}).map((q) => q.id)).toEqual(['a'])
    const shown = visibleQuestions(def, { a: 's1' })
    expect(shown.map((q) => q.id)).toEqual(['a', 'b'])
    const hidden = submissionValues(props, def, { a: 's2' })
    expect(hidden.missing).toEqual([])
    expect(hidden.values).toEqual({ s: 's2' })
    const missed = submissionValues(props, def, { a: 's1' })
    expect(missed.missing).toEqual(['b'])
  })

  it('maps answers to row values, wrapping place names', () => {
    const def = defaultFormDef(props)
    const out = submissionValues(props, def, { q_title: 'Ada', q_n: 3, q_p: 'Paris', q_s: '' })
    expect(out.values).toEqual({ title: 'Ada', n: 3, p: { name: 'Paris' } })
    expect(out.missing).toEqual([])
    const blank = submissionValues(props, def, {})
    expect(blank.missing).toEqual(['q_title'])
  })
})
