import { describe, expect, it } from 'vitest'
import { formatDateText } from './dateFormat'

describe('a stored date reads like a date', () => {
  it('spells a single day out', () => {
    expect(formatDateText({ start: '2027-02-19' })).toBe('Feb 19, 2027')
    expect(formatDateText({ start: '2027-12-01' })).toBe('Dec 1, 2027')
  })

  it('collapses a range inside one month to its second day', () => {
    expect(formatDateText({ start: '2027-01-19', end: '2027-01-21' })).toBe('Jan 19 → 21, 2027')
  })

  it('names both months of a range inside one year, and both years when they differ', () => {
    expect(formatDateText({ start: '2027-01-19', end: '2027-02-03' })).toBe('Jan 19 → Feb 3, 2027')
    expect(formatDateText({ start: '2026-12-30', end: '2027-01-02' })).toBe('Dec 30, 2026 → Jan 2, 2027')
  })

  it('keeps a time the value carries', () => {
    expect(formatDateText({ start: '2027-02-19T14:30' })).toBe('Feb 19, 2027, 14:30')
    expect(formatDateText({ start: '2027-02-19T09:00', end: '2027-02-19T11:30' })).toBe(
      'Feb 19, 2027, 09:00 → 11:30',
    )
  })

  it('does not shift a day through a timezone', () => {
    // A day stored as a plain date must read as that day everywhere, including east of UTC.
    expect(formatDateText({ start: '2027-01-01' })).toBe('Jan 1, 2027')
  })

  it('gives back nothing for an empty value and the raw text for something it cannot read', () => {
    expect(formatDateText(null)).toBe('')
    expect(formatDateText({ start: '' })).toBe('')
    expect(formatDateText({ start: 'someday' })).toBe('someday')
  })
})
