// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { interfaceMapSlot } from './interfaceMapSlot'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('interfaceMapSlot', () => {
  it('draws one marker per pin, passes the style, and opens a row on click', () => {
    const mapProps: Record<string, unknown>[] = []
    const Map = (p: Record<string, unknown>) => {
      mapProps.push(p)
      return <div>{p['children'] as ReactNode}</div>
    }
    const MapMarker = (p: Record<string, unknown>) => (
      <button type="button" onClick={p['onClick'] as () => void}>
        {String(p['tooltip'])}
      </button>
    )
    const onOpen = vi.fn()
    const slot = interfaceMapSlot({ Map, MapMarker }, { style: 'https://example.test/style.json' })
    const el = document.createElement('div')
    document.body.appendChild(el)
    act(() => {
      createRoot(el).render(
        <>
          {slot({
            pins: [
              { id: 'a', name: 'Berlin', title: 'A', lat: 52, lng: 13 },
              { id: 'b', name: 'Paris', title: 'B', lat: 48, lng: 2 },
            ],
            onOpen,
          })}
        </>,
      )
    })
    expect(mapProps[0]?.['mapStyle']).toBe('https://example.test/style.json')
    const buttons = el.querySelectorAll('button')
    expect(buttons).toHaveLength(2)
    act(() => buttons[1]?.click())
    expect(onOpen).toHaveBeenCalledWith('b')
  })
})
