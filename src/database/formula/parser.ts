/** Formula syntax tree. The parser never evaluates anything and never uses eval or Function. */
export type Expr =
  | { readonly kind: 'num'; readonly value: number }
  | { readonly kind: 'str'; readonly value: string }
  | { readonly kind: 'bool'; readonly value: boolean }
  | { readonly kind: 'list'; readonly items: readonly Expr[] }
  | { readonly kind: 'ident'; readonly name: string }
  | { readonly kind: 'unary'; readonly op: '-' | '!' | 'not'; readonly arg: Expr }
  | { readonly kind: 'binary'; readonly op: string; readonly left: Expr; readonly right: Expr }
  | { readonly kind: 'cond'; readonly test: Expr; readonly then: Expr; readonly otherwise: Expr }
  | { readonly kind: 'call'; readonly name: string; readonly args: readonly Expr[]; readonly receiver?: Expr }

export class FormulaSyntaxError extends Error {
  readonly position: number
  constructor(message: string, position: number) {
    super(message)
    this.name = 'FormulaSyntaxError'
    this.position = position
  }
}

type Token =
  | { readonly t: 'num'; readonly v: number; readonly at: number }
  | { readonly t: 'str'; readonly v: string; readonly at: number }
  | { readonly t: 'id'; readonly v: string; readonly at: number }
  | { readonly t: 'op'; readonly v: string; readonly at: number }
  | { readonly t: 'end'; readonly at: number }

const OPS = [
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '+',
  '-',
  '*',
  '/',
  '%',
  '^',
  '<',
  '>',
  '!',
  '(',
  ')',
  '[',
  ']',
  ',',
  '.',
  '?',
  ':',
]
export const MAX_FORMULA_LENGTH = 10_000
const MAX_DEPTH = 64

function lex(source: string): Token[] {
  if (source.length > MAX_FORMULA_LENGTH) throw new FormulaSyntaxError('The formula is too long.', 0)
  const out: Token[] = []
  let i = 0
  while (i < source.length) {
    const c = source[i] as string
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (c === '"') {
      let v = ''
      const at = i++
      for (;;) {
        const d = source[i]
        if (d === undefined) throw new FormulaSyntaxError('Unclosed text. Add a closing quote.', at)
        if (d === '"') break
        if (d === '\\') {
          const e = source[i + 1]
          if (e === undefined) throw new FormulaSyntaxError('Unclosed text. Add a closing quote.', at)
          v += e === 'n' ? '\n' : e === 't' ? '\t' : e
          i += 2
        } else {
          v += d
          i++
        }
      }
      i++
      out.push({ t: 'str', v, at })
      continue
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(source[i + 1] ?? ''))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(i))
      const text = m?.[0] ?? c
      out.push({ t: 'num', v: Number(text), at: i })
      i += text.length
      continue
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i))
      const text = m?.[0] ?? c
      out.push({ t: 'id', v: text, at: i })
      i += text.length
      continue
    }
    const op = OPS.find((o) => source.startsWith(o, i))
    if (!op) throw new FormulaSyntaxError(`Unexpected character "${c}".`, i)
    out.push({ t: 'op', v: op, at: i })
    i += op.length
  }
  out.push({ t: 'end', at: source.length })
  return out
}

const BINARY: Readonly<Record<string, { prec: number; right?: boolean }>> = {
  '||': { prec: 1 },
  or: { prec: 1 },
  '&&': { prec: 2 },
  and: { prec: 2 },
  '==': { prec: 3 },
  '!=': { prec: 3 },
  '<': { prec: 4 },
  '>': { prec: 4 },
  '<=': { prec: 4 },
  '>=': { prec: 4 },
  '+': { prec: 5 },
  '-': { prec: 5 },
  '*': { prec: 6 },
  '/': { prec: 6 },
  '%': { prec: 6 },
  '^': { prec: 8, right: true },
}
const UNARY_PREC = 7

/** Parses a formula. Throws FormulaSyntaxError with a position and a plain message. */
export function parseFormula(source: string): Expr {
  const tokens = lex(source)
  let p = 0
  const peek = () => tokens[p] as Token
  const next = () => tokens[p++] as Token
  const isOp = (v: string) => {
    const t = peek()
    return t.t === 'op' && t.v === v
  }
  const expectOp = (v: string) => {
    const t = next()
    if (t.t !== 'op' || t.v !== v) throw new FormulaSyntaxError(`Expected "${v}".`, t.at)
  }

  const binaryOp = (): string | null => {
    const t = peek()
    if (t.t === 'op' && BINARY[t.v]) return t.v
    if (t.t === 'id' && (t.v === 'and' || t.v === 'or')) return t.v
    return null
  }

  function expression(minPrec: number, depth: number): Expr {
    if (depth > MAX_DEPTH) throw new FormulaSyntaxError('The formula is nested too deeply.', peek().at)
    let left = unary(depth)
    for (;;) {
      const op = binaryOp()
      if (!op) break
      const info = BINARY[op] as { prec: number; right?: boolean }
      if (info.prec < minPrec) break
      next()
      const right = expression(info.right ? info.prec : info.prec + 1, depth + 1)
      left = { kind: 'binary', op: op === 'and' ? '&&' : op === 'or' ? '||' : op, left, right }
    }
    if (minPrec <= 0 && isOp('?')) {
      next()
      const then = expression(0, depth + 1)
      expectOp(':')
      const otherwise = expression(0, depth + 1)
      return { kind: 'cond', test: left, then, otherwise }
    }
    return left
  }

  function unary(depth: number): Expr {
    const t = peek()
    if (t.t === 'op' && (t.v === '-' || t.v === '!')) {
      next()
      return { kind: 'unary', op: t.v, arg: expression(UNARY_PREC, depth + 1) }
    }
    if (t.t === 'id' && t.v === 'not' && !(tokens[p + 1]?.t === 'op' && (tokens[p + 1] as { v: string }).v === '(')) {
      next()
      return { kind: 'unary', op: 'not', arg: expression(UNARY_PREC, depth + 1) }
    }
    return postfix(depth)
  }

  function args(depth: number): Expr[] {
    const list: Expr[] = []
    if (isOp(')')) {
      next()
      return list
    }
    for (;;) {
      list.push(expression(0, depth + 1))
      if (isOp(',')) {
        next()
        continue
      }
      expectOp(')')
      return list
    }
  }

  function postfix(depth: number): Expr {
    let node = primary(depth)
    while (isOp('.')) {
      next()
      const name = next()
      if (name.t !== 'id') throw new FormulaSyntaxError('Expected a function name after ".".', name.at)
      expectOp('(')
      node = { kind: 'call', name: name.v, args: args(depth), receiver: node }
    }
    return node
  }

  function primary(depth: number): Expr {
    const t = next()
    switch (t.t) {
      case 'num':
        return { kind: 'num', value: t.v }
      case 'str':
        return { kind: 'str', value: t.v }
      case 'id':
        if (t.v === 'true' || t.v === 'false') return { kind: 'bool', value: t.v === 'true' }
        if (isOp('(')) {
          next()
          return { kind: 'call', name: t.v, args: args(depth) }
        }
        return { kind: 'ident', name: t.v }
      case 'op':
        if (t.v === '(') {
          const inner = expression(0, depth + 1)
          expectOp(')')
          return inner
        }
        if (t.v === '[') {
          const items: Expr[] = []
          if (isOp(']')) {
            next()
            return { kind: 'list', items }
          }
          for (;;) {
            items.push(expression(0, depth + 1))
            if (isOp(',')) {
              next()
              continue
            }
            expectOp(']')
            return { kind: 'list', items }
          }
        }
        throw new FormulaSyntaxError(`Unexpected "${t.v}".`, t.at)
      case 'end':
        throw new FormulaSyntaxError('The formula ends too early.', t.at)
    }
  }

  if (source.trim() === '') throw new FormulaSyntaxError('The formula is empty.', 0)
  const tree = expression(0, 0)
  const rest = peek()
  if (rest.t !== 'end')
    throw new FormulaSyntaxError(`Unexpected "${rest.t === 'op' || rest.t === 'id' ? rest.v : 'value'}".`, rest.at)
  return tree
}
