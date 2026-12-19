// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OPTION_COLORS, OptionColorChip, colorNameFor, colorValueFor } from './optionColor'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

describe('the option colour picker', () => {
  it('maps the app palette to database colour names in both directions', () => {
    expect(OPTION_COLORS.length).toBe(10)
    expect(colorNameFor(colorValueFor('blue'))).toBe('blue')
    expect(colorNameFor(colorValueFor('red'))).toBe('red')
    expect(colorNameFor(null)).toBe('default')
    expect(colorValueFor('default')).toBeNull()
  })

  it('opens the shared picker and reports the colour that was chosen', () => {
    const onChange = vi.fn()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const root = createRoot(el)
    act(() =>
      root.render(<OptionColorChip option={{ id: 'o1', name: 'Discovery', color: 'gray' }} onChange={onChange} />),
    )
    // The chip is the control: it carries the option's colour and opens the picker itself.
    const chip = document.querySelector<HTMLButtonElement>('.page-db__chip--control')
    expect(chip?.textContent).toBe('Discovery')
    expect(chip?.className).toContain('page-db__chip--gray')
    expect(document.querySelector('.page-db__swatch')).toBeNull()
    act(() => chip?.click())
    // The picker that appears is the editor's own ColorPicker, with its palette.
    const group = document.querySelector('[role="group"][aria-label="Option colour"]')
    expect(group).not.toBeNull()
    const choices = [...(group?.querySelectorAll('button') ?? [])].map((b) => b.getAttribute('aria-label'))
    expect(choices).toEqual([
      'No highlight',
      'Gray',
      'Brown',
      'Orange',
      'Yellow',
      'Green',
      'Blue',
      'Purple',
      'Pink',
      'Red',
    ])
    act(() => {
      const blue = [...(group?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
        (b) => b.getAttribute('aria-label') === 'Blue',
      )
      blue?.click()
    })
    expect(onChange).toHaveBeenCalledWith('blue')
    act(() => root.unmount())
  })
})
