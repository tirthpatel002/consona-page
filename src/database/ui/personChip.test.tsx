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

  it('draws the face when there is one, and the letter when the face fails to load', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    act(() => {
      createRoot(host).render(
        <PersonChip person={{ id: 'p1', name: 'Tom Okafor', avatarUrl: 'https://example.com/tom.png' }} />,
      )
    })
    const img = host.querySelector<HTMLImageElement>('.page-db__avatar img')
    expect(img?.getAttribute('src')).toBe('https://example.com/tom.png')
    expect(img?.getAttribute('alt')).toBe('')

    // A broken URL must leave neither a broken-image icon nor an empty circle: the letter takes the same box.
    act(() => {
      img?.dispatchEvent(new Event('error', { bubbles: false }))
    })
    expect(host.querySelector('.page-db__avatar img')).toBeNull()
    expect(host.querySelector('.page-db__avatar')?.textContent).toBe('T')
    expect(host.querySelector('.page-db__person .page-db__chip-text')?.textContent).toBe('Tom Okafor')
  })

  it('keeps the letter when a person has no face at all', () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    act(() => {
      createRoot(host).render(<PersonChip person={{ id: 'p2', name: 'nadia rahman' }} />)
    })
    expect(host.querySelector('.page-db__avatar img')).toBeNull()
    expect(host.querySelector('.page-db__avatar')?.textContent).toBe('N')
  })
})
