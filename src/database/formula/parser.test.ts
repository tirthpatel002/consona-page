import { describe, expect, it } from 'vitest'
import { FormulaSyntaxError, parseFormula, type Expr } from './parser'

const show = (e: Expr): string => {
  switch (e.kind) {
    case 'num':
      return String(e.value)
    case 'str':
      return JSON.stringify(e.value)
    case 'bool':
      return String(e.value)
    case 'ident':
      return e.name
    case 'list':
      return `[${e.items.map(show).join(',')}]`
    case 'unary':
      return `(${e.op}${show(e.arg)})`
    case 'binary':
      return `(${show(e.left)}${e.op}${show(e.right)})`
    case 'cond':
      return `(${show(e.test)}?${show(e.then)}:${show(e.otherwise)})`
    case 'call':
      return `${e.receiver ? `${show(e.receiver)}.` : ''}${e.name}(${e.args.map(show).join(',')})`
  }
}
const p = (s: string) => show(parseFormula(s))

describe('formula parser', () => {
  it('follows operator precedence and associativity', () => {
    expect(p('1 + 2 * 3')).toBe('(1+(2*3))')
    expect(p('(1 + 2) * 3')).toBe('((1+2)*3)')
    expect(p('2 ^ 3 ^ 2')).toBe('(2^(3^2))')
    expect(p('-2 ^ 2')).toBe('(-(2^2))')
    expect(p('1 - 2 - 3')).toBe('((1-2)-3)')
    expect(p('a and b or c')).toBe('((a&&b)||c)')
    expect(p('a == 1 && b != 2')).toBe('((a==1)&&(b!=2))')
    expect(p('not a')).toBe('(nota)')
    expect(p('!a')).toBe('(!a)')
  })

  it('parses calls, methods, lists, strings and the conditional operator', () => {
    expect(p('prop("Name")')).toBe('prop("Name")')
    expect(p('"abc".length()')).toBe('"abc".length()')
    expect(p('[1, 2, 3].map(current * 2)')).toBe('[1,2,3].map((current*2))')
    expect(p('x > 1 ? "big" : "small"')).toBe('((x>1)?"big":"small")')
    expect(p('let(a, 1, a + 1)')).toBe('let(a,1,(a+1))')
    expect(p('"a\\"b\\n"')).toBe(JSON.stringify('a"b\n'))
    expect(p('1.5e2 + .5')).toBe('(150+0.5)')
    expect(p('f()')).toBe('f()')
  })

  it('reports plain errors with positions', () => {
    const fail = (s: string) => {
      try {
        parseFormula(s)
      } catch (e) {
        if (e instanceof FormulaSyntaxError) return `${e.message}@${String(e.position)}`
        throw e
      }
      return 'no error'
    }
    expect(fail('')).toContain('empty')
    expect(fail('1 +')).toContain('ends too early')
    expect(fail('(1 + 2')).toContain('Expected ")"')
    expect(fail('"abc')).toContain('Unclosed text')
    expect(fail('1 2')).toContain('Unexpected')
    expect(fail('1 # 2')).toBe('Unexpected character "#".@2')
    expect(fail('a.')).toContain('Expected a function name')
    expect(fail('('.repeat(200))).toContain('nested too deeply')
    expect(fail('x'.repeat(10_001))).toContain('too long')
  })

  it('never evaluates code', () => {
    // Property-looking text is just an identifier or a string. Nothing here can reach the host.
    expect(p('constructor')).toBe('constructor')
    expect(p('"__proto__"')).toBe('"__proto__"')
  })
})
