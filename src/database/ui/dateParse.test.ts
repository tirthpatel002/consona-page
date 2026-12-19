import { describe, expect, it } from 'vitest'
import { parseTypedDate } from './dateParse'

const today = '2027-03-10' // a Wednesday

describe('reading a typed date', () => {
  it('takes an ISO date, with or without padding', () => {
    expect(parseTypedDate('2027-04-02', today)).toBe('2027-04-02')
    expect(parseTypedDate('2027-4-2', today)).toBe('2027-04-02')
  })

  it('takes today, tomorrow and yesterday', () => {
    expect(parseTypedDate('today', today)).toBe('2027-03-10')
    expect(parseTypedDate('tomorrow', today)).toBe('2027-03-11')
    expect(parseTypedDate('yesterday', today)).toBe('2027-03-09')
  })

  it('takes a weekday as the next one', () => {
    expect(parseTypedDate('friday', today)).toBe('2027-03-12')
    expect(parseTypedDate('wed', today)).toBe('2027-03-10')
    expect(parseTypedDate('thursday', today)).toBe('2027-03-11')
  })

  it('takes a month written as a name, either way round', () => {
    expect(parseTypedDate('4 mar 2027', today)).toBe('2027-03-04')
    expect(parseTypedDate('mar 4 2027', today)).toBe('2027-03-04')
    expect(parseTypedDate('March 4, 2027', today)).toBe('2027-03-04')
  })

  it('refuses a date that could be read two ways', () => {
    expect(parseTypedDate('3/4/2027', today)).toBeNull()
    expect(parseTypedDate('04/03/27', today)).toBeNull()
  })

  it('refuses a day that does not exist', () => {
    expect(parseTypedDate('2027-02-30', today)).toBeNull()
    expect(parseTypedDate('31 apr 2027', today)).toBeNull()
  })

  it('refuses nonsense and emptiness', () => {
    expect(parseTypedDate('', today)).toBeNull()
    expect(parseTypedDate('soon', today)).toBeNull()
    expect(parseTypedDate('next tuesday', today)).toBeNull()
  })
})
