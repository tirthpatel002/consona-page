import { describe, expect, it } from 'vitest'
import { parse, safeParse } from 'zod/v4/core'
import { CALLOUT_VARIANTS, calloutActions, calloutSchema, calloutTemplate } from './model'

describe('callout model', () => {
  it('template satisfies the schema', () => expect(safeParse(calloutSchema, calloutTemplate()).success).toBe(true))

  it('defaults the variant, keeps title optional and strips unknown keys', () => {
    expect(parse(calloutSchema, { body: 'Hi', extra: 1 })).toEqual({ variant: 'info', body: 'Hi' })
  })

  it('accepts a note with nothing written in it yet, and rejects an unknown variant or non-object props', () => {
    // An empty body is a note waiting for its text: it draws no body line, so it is not a broken block.
    expect(safeParse(calloutSchema, { body: '' }).success).toBe(true)
    expect(safeParse(calloutSchema, { variant: 'loud', body: 'x' }).success).toBe(false)
    expect(safeParse(calloutSchema, 'nope').success).toBe(false)
  })

  it('has one valid action per variant that sets it', () => {
    const props = calloutTemplate()
    expect(calloutActions.map((a) => a.apply(props).variant)).toEqual([...CALLOUT_VARIANTS])
    for (const action of calloutActions) expect(safeParse(calloutSchema, action.apply(props)).success).toBe(true)
  })

  it('marks the current variant in the action label', () => {
    const labels = calloutActions.map((a) => (typeof a.label === 'function' ? a.label(calloutTemplate()) : a.label))
    expect(labels[0]).toBe('✓ Style: info')
    expect(labels[1]).toBe('Style: success')
  })
})
