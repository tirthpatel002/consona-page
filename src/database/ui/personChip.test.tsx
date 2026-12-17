// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { PersonChip } from './cells'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

/** The name is its own element so it can ellipsise at the column edge instead of being clipped mid-letter. */
describe('person chip', () => {
  it('puts the name in the truncating element', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    act(() => {
      createRoot(host).render(<PersonChip person={{ id: 'p1', name: 'Tom Okafor' }} />)
    })
    const name = host.querySelector('.page-db__person .page-db__chip-text')
    expect(name?.textContent).toBe('Tom Okafor')
  })
})
