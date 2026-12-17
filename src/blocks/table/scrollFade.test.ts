import { describe, expect, it } from 'vitest'
import { scrollFadeState } from './scrollFade'

describe('table edge fades', () => {
  it('shows no fade when the table fits the block', () => {
    expect(scrollFadeState(0, 746, 746)).toEqual({ left: false, right: false })
  })

  it('ignores fractional layout noise', () => {
    expect(scrollFadeState(0, 746.4, 746)).toEqual({ left: false, right: false })
  })

  it('shows only the right fade at the start of travel', () => {
    expect(scrollFadeState(0, 660, 356)).toEqual({ left: false, right: true })
  })

  it('shows both fades in the middle', () => {
    expect(scrollFadeState(150, 660, 356)).toEqual({ left: true, right: true })
  })

  it('drops the right fade at the end of travel', () => {
    expect(scrollFadeState(304, 660, 356)).toEqual({ left: true, right: false })
  })
})
