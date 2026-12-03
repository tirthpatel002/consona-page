import { describe, expect, it } from 'vitest'
import { evaluateFormula, FormulaRuntimeError, toText, type FValue } from './eval'

const NOW = Date.parse('2026-12-04T10:30:00Z')
const props: Record<string, FValue> = { Name: 'Ada', Price: 12.5, Qty: 4, Tags: ['a', 'b', 'a'], Done: false }
const run = (s: string): string => {
  const r = evaluateFormula(s, {
    now: NOW,
    prop: (n) => {
      if (n in props) return props[n] as FValue
      throw new FormulaRuntimeError(`No property "${n}".`)
    },
  })
  return r.ok ? toText(r.value) : `ERR ${r.message}`
}

describe('formula evaluation', () => {
  it('does arithmetic with precedence and text joins', () => {
    expect(run('1 + 2 * 3')).toBe('7')
    expect(run('prop("Price") * prop("Qty")')).toBe('50')
    expect(run('2 ^ 10')).toBe('1024')
    expect(run('10 % 4')).toBe('2')
    expect(run('"a" + 1 + 2')).toBe('a12')
    expect(run('0.1 + 0.2')).toBe('0.3')
  })

  it('handles conditionals, ifs, let and logic', () => {
    expect(run('if(prop("Qty") > 3, "many", "few")')).toBe('many')
    expect(run('prop("Qty") > 9 ? "big" : "small"')).toBe('small')
    expect(run('ifs(1 > 2, "a", 2 > 3, "b", "c")')).toBe('c')
    expect(run('let(x, 5, y, x * 2, x + y)')).toBe('15')
    expect(run('true and not false')).toBe('true')
    expect(run('and(true, 0)')).toBe('false')
    expect(run('or(false, "x")')).toBe('true')
    expect(run('empty("") and empty([])')).toBe('true')
  })

  it('short-circuits so the unused branch never fails', () => {
    expect(run('if(true, 1, 1 / 0)')).toBe('1')
    expect(run('false && prop("Missing")')).toBe('false')
  })

  it('math functions', () => {
    expect(run('round(2.5)')).toBe('3')
    expect(run('round(-2.5)')).toBe('-3')
    expect(run('round(3.14159, 2)')).toBe('3.14')
    expect(run('max(1, 9, 3)')).toBe('9')
    expect(run('min([4, 2, 8])')).toBe('2')
    expect(run('sum(1, 2, [3, 4])')).toBe('10')
    expect(run('median(1, 3, 2, 10)')).toBe('2.5')
    expect(run('mean(2, 4)')).toBe('3')
    expect(run('abs(-3) + sqrt(16) + floor(1.9) + ceil(1.1)')).toBe('10')
    expect(run('toNumber("42") + 1')).toBe('43')
  })

  it('text functions and method calls', () => {
    expect(run('"Hello".upper()')).toBe('HELLO')
    expect(run('prop("Name").length()')).toBe('3')
    expect(run('replaceAll("a-b-c", "-", "+")')).toBe('a+b+c')
    expect(run('"a,b,c".split(",").join(" | ")')).toBe('a | b | c')
    expect(run('slice("abcdef", 1, 3)')).toBe('bc')
    expect(run('contains("hello", "ell")')).toBe('true')
    expect(run('repeat("ab", 3)')).toBe('ababab')
    expect(run('"  x ".trim()')).toBe('x')
  })

  it('list functions with current and index', () => {
    expect(run('prop("Tags").unique().length()')).toBe('2')
    expect(run('[1, 2, 3].map(current * 2)')).toBe('2, 4, 6')
    expect(run('[1, 2, 3, 4].filter(current % 2 == 0)')).toBe('2, 4')
    expect(run('[3, 1, 2].sort()')).toBe('1, 2, 3')
    expect(run('[5, 6].map(index)')).toBe('0, 1')
    expect(run('["b", "a"].sortBy(current)')).toBe('a, b')
    expect(run('[1, 2, 3].find(current > 1)')).toBe('2')
    expect(run('[1, 2, 3].some(current > 2)')).toBe('true')
    expect(run('[1, 2, 3].every(current > 2)')).toBe('false')
    expect(run('at([1, 2, 3], -1)')).toBe('3')
    expect(run('first([7, 8]) + last([7, 8])')).toBe('15')
    expect(run('concat([1], [2, 3])')).toBe('1, 2, 3')
  })

  it('date functions', () => {
    expect(run('formatDate(now(), "YYYY-MM-DD")')).toBe('2026-12-04')
    expect(run('formatDate(today(), "dddd, MMMM D")')).toBe('Friday, December 4')
    expect(run('dateAdd(parseDate("2026-01-31"), 1, "months")')).toBe('2026-03-03')
    expect(run('dateSubtract(today(), 7, "days")')).toBe('2026-11-27')
    expect(run('dateBetween(parseDate("2026-12-25"), today(), "days")')).toBe('21')
    expect(run('dateBetween(parseDate("2027-12-03"), parseDate("2026-12-04"), "years")')).toBe('0')
    expect(run('year(today()) * 100 + month(today())')).toBe('202612')
    expect(run('day(today())')).toBe('5')
    expect(run('today() < parseDate("2027-01-01")')).toBe('true')
  })

  it('returns plain errors instead of throwing', () => {
    expect(run('1 / 0')).toBe('ERR Division by zero.')
    expect(run('foo(1)')).toBe('ERR There is no function called "foo".')
    expect(run('abs(1, 2)')).toContain('takes 1 argument')
    expect(run('x + 1')).toContain('prop("x")')
    expect(run('1 +')).toContain('ends too early')
    expect(run('abs("a")')).toContain('Expected a number')
    expect(run('1 < "a"')).toContain('Cannot compare')
    expect(run('prop("Missing")')).toBe('ERR No property "Missing".')
    expect(run('toNumber("x")')).toContain('Cannot turn')
  })

  it('stops runaway formulas', () => {
    const big = `[${Array.from({ length: 100 }, (_, i) => String(i)).join(',')}]`
    expect(run(`let(a, ${big}, a.map(a.map(a.map(current))))`)).toContain('too heavy')
    expect(run('repeat("ab", 1000000000)')).toContain('too long')
  })

  it('cannot reach the host', () => {
    expect(run('constructor')).toContain('not defined')
    expect(run('toString(1)')).toContain('no function')
    expect(run('__proto__()')).toContain('no function')
  })

  it('covers the math, text and date helpers', () => {
    expect(run('log10(1000)')).toBe('3')
    expect(run('log2(8)')).toBe('3')
    expect(run('add(2, 3)')).toBe('5')
    expect(run('subtract(5, 3)')).toBe('2')
    expect(run('multiply(4, 3)')).toBe('12')
    expect(run('divide(9, 3)')).toBe('3')
    expect(run('divide(1, 0)')).toMatch(/^ERR/)
    expect(run('count(prop("Tags"))')).toBe('3')
    expect(run('padStart("7", 3, "0")')).toBe('007')
    expect(run('padEnd("7", 3, "0")')).toBe('700')
    expect(run('link("Docs", "https://example.com")')).toBe('Docs (https://example.com)')
    expect(run('style("x", "b")')).toBe('x')
    expect(run('test("abc123", "[0-9]+")')).toBe('true')
    expect(run('test("abc", "[0-9]+")')).toBe('false')
    expect(run('replaceRegex("a1b22", "[0-9]+", "#")')).toBe('a#b#')
    expect(run('test("aaaa", "(a+)+$")')).toMatch(/^ERR/)
    expect(run('test("aa", "(a)\\\\1")')).toMatch(/^ERR/)
    expect(
      run('formatDate(dateStart(dateRange(parseDate("2026-01-02"), parseDate("2026-02-03"))), "YYYY-MM-DD")'),
    ).toBe('2026-01-02')
    expect(run('formatDate(dateEnd(dateRange(parseDate("2026-01-02"), parseDate("2026-02-03"))), "YYYY-MM-DD")')).toBe(
      '2026-02-03',
    )
    expect(run('formatDate(start(parseDate("2026-05-06")), "D/M/YYYY")')).toBe('6/5/2026')
  })
})
