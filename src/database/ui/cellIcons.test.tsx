// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProperty } from '../schema'
import type { Property, PropertyType, StoredRow } from '../types'
import { CellDisplay } from './cells'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

afterEach(() => {
  document.body.innerHTML = ''
})

const row = (values: StoredRow['values']): StoredRow => ({
  id: 'r1',
  databaseId: 'd1',
  values,
  revision: 1,
  seq: 0,
  createdAt: 0,
  updatedAt: 0,
})

function show(type: PropertyType, values: StoredRow['values'], name = 'Cell') {
  const property: Property = makeProperty(name, type, undefined, 'p1')
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  act(() => root.render(<CellDisplay property={property} row={row(values)} />))
  return { el, unmount: () => act(() => root.unmount()) }
}

describe('cell icons', () => {
  it('shows a link without its scheme', () => {
    const { el, unmount } = show('url', { p1: 'https://example.com/owen' })
    expect(el.textContent).toBe('example.com/owen')
    expect(el.querySelector('a')?.getAttribute('href')).toBe('https://example.com/owen')
    unmount()
  })

  it('gives a document the glyph of its kind and a picture a thumbnail', () => {
    const { el, unmount } = show('files', {
      p1: [
        { name: 'brief.pdf', url: 'https://example.com/brief.pdf' },
        { name: 'shot.png', url: 'https://example.com/shot.png' },
      ],
    })
    const chips = [...el.querySelectorAll('.page-db__file')]
    // The document keeps its glyph chip; the picture is drawn as a thumbnail of itself instead.
    expect(chips).toHaveLength(1)
    expect(chips[0]?.querySelector('svg')).not.toBeNull()
    expect(chips[0]?.textContent).toBe('brief.pdf')
    expect(el.querySelector('img.page-db__file-thumb')?.getAttribute('src')).toBe('https://example.com/shot.png')
    unmount()
  })

  it('gives a file with no extension a plain file glyph rather than nothing', () => {
    const { el, unmount } = show('files', { p1: [{ name: 'README' }] })
    expect(el.querySelector('.page-db__file svg')).not.toBeNull()
    unmount()
  })

  it('draws no chip for an empty files cell', () => {
    const { el, unmount } = show('files', { p1: [] })
    expect(el.querySelector('.page-db__chip')).toBeNull()
    unmount()
  })
})
