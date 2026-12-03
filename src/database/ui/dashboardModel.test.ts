import { describe, expect, it } from 'vitest'
import { parseWidgets, widgetHeight, widgetsToJson } from './dashboardModel'

describe('dashboardModel', () => {
  it('round-trips widgets and drops bad entries', () => {
    const widgets = [
      { id: 'w1', databaseId: 'd1', viewId: 'v9', height: 'tall' as const },
      { id: 'w2', databaseId: 'd2' },
    ]
    expect(parseWidgets(widgetsToJson(widgets))).toEqual(widgets)
    expect(parseWidgets([{ id: 'x' }, { id: 'ok', databaseId: 'd3', height: 'huge' }, 'nope'])).toEqual([
      { id: 'ok', databaseId: 'd3' },
    ])
    expect(parseWidgets(undefined)).toEqual([])
    expect(parseWidgets('text' as never)).toEqual([])
  })

  it('maps row heights to pixels with a medium default', () => {
    expect(widgetHeight({ id: 'w', databaseId: 'd' })).toBe(400)
    expect(widgetHeight({ id: 'w', databaseId: 'd', height: 'short' })).toBe(240)
    expect(widgetHeight({ id: 'w', databaseId: 'd', height: 'tall' })).toBe(560)
  })
})
