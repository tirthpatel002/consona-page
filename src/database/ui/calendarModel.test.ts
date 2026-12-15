import type { StoredRow } from '../types'
import { describe, expect, it } from 'vitest'
import { monthDays, moveDate, openingMonth, rowsByDay, shiftMonth, weekDays } from './calendarModel'

const row = (id: string, start?: string, end?: string): StoredRow => ({
  id,
  databaseId: 'd',
  values: start ? { due: end ? { start, end } : { start } } : {},
  revision: 1,
  seq: 1,
  createdAt: 0,
  updatedAt: 0,
})

describe('calendar model', () => {
  it('lays out whole weeks for December 2026 (starts on Tuesday)', () => {
    const days = monthDays(2026, 11)
    expect(days[0]).toBe('2026-11-29')
    expect(days.length % 7).toBe(0)
    expect(days.at(-1)).toBe('2027-01-02')
    expect(monthDays(2026, 11, 1)[0]).toBe('2026-11-30')
  })
  it('gives the week around a day', () => {
    expect(weekDays('2026-12-04')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ])
  })
  it('puts ranges on every day they cover', () => {
    const visible = new Set(monthDays(2026, 11))
    const map = rowsByDay([row('a', '2026-12-03', '2026-12-05'), row('b', '2026-12-04'), row('c')], 'due', visible)
    expect(map.get('2026-12-03')?.map((r) => r.id)).toEqual(['a'])
    expect(map.get('2026-12-04')?.map((r) => r.id)).toEqual(['a', 'b'])
    expect(map.get('2026-12-05')?.map((r) => r.id)).toEqual(['a'])
    expect(map.get('2026-12-06')).toBeUndefined()
  })
  it('moves a date and keeps its length and time', () => {
    expect(moveDate({ start: '2026-12-03', end: '2026-12-05' }, '2026-12-10')).toEqual({
      start: '2026-12-10',
      end: '2026-12-12',
    })
    expect(moveDate({ start: '2026-12-03T09:30' }, '2026-12-08').start).toBe('2026-12-08T09:30')
    expect(moveDate(undefined, '2026-12-08')).toEqual({ start: '2026-12-08' })
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 })
  })
})

describe('opening month', () => {
  it('opens on today when the data spans it', () => {
    expect(openingMonth('2027-01-15', ['2027-01-02', '2027-03-01'])).toBe('2027-01-15')
  })
  it('opens on the nearest month that has rows when today is outside the data', () => {
    expect(openingMonth('2026-12-15', ['2027-01-18', '2027-04-12'])).toBe('2027-01-18')
    expect(openingMonth('2027-06-01', ['2027-01-18', '2027-04-12'])).toBe('2027-04-12')
  })
  it('opens on today when there are no dates at all', () => {
    expect(openingMonth('2026-12-15', [])).toBe('2026-12-15')
  })
})
