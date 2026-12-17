// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { attachCellSpellcheck } from './cellSpellcheck'

/**
 * At rest a table read as a page of red squiggles: the editor host spellchecks, so every cell was underlined
 * ("Priya Raman", "Tom Okafo", "cutover") whether or not anyone was editing it.
 */
describe('table spellcheck', () => {
  it('is off for the table, and nothing inside it carries a flag of its own', () => {
    const wrapper = document.createElement('div')
    wrapper.innerHTML = '<table><tbody><tr><td>Priya Raman</td><td>Tom Okafo</td></tr></tbody></table>'
    document.body.appendChild(wrapper)
    const detach = attachCellSpellcheck(wrapper)
    expect(wrapper.getAttribute('spellcheck')).toBe('false')
    expect(wrapper.querySelectorAll('[spellcheck]').length).toBe(0)
    detach()
    expect(wrapper.getAttribute('spellcheck')).toBeNull()
    wrapper.remove()
  })
})
