import { describe, expect, it } from 'vitest'
import { slashTrigger } from './slashExtension'

describe('slash trigger', () => {
  it('keeps spaces in the query so "/table of contents" reaches the menu', () => {
    // Without allowSpaces the menu closes on the first space and the text lands as plain typing.
    expect(slashTrigger.allowSpaces).toBe(true)
    expect(slashTrigger.char).toBe('/')
  })
})
