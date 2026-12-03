import { describe, expect, it } from 'vitest'
import type { StoredRow } from '../types'
import { nestRows, progressOfChildren } from './nestModel'

const row = (id: string, parent?: string): StoredRow => ({
  id,
  databaseId: 'd',
  values: parent ? { parent: [parent] } : {},
  revision: 1,
  seq: 1,
  createdAt: 0,
  updatedAt: 0,
})
const parentOf = (r: StoredRow) => (r.values['parent'] as string[] | undefined)?.[0]

describe('nesting', () => {
  const rows = [row('a'), row('b', 'a'), row('c', 'b'), row('d'), row('e', 'zzz')]
  it('hides sub-items of collapsed parents', () => {
    const n = nestRows(rows, parentOf, new Set())
    expect(n.rows.map((r) => r.id)).toEqual(['a', 'd', 'e'])
    expect([...n.parents].sort()).toEqual(['a', 'b'])
  })
  it('shows them nested with depth when expanded', () => {
    const n = nestRows(rows, parentOf, new Set(['a', 'b']))
    expect(n.rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(n.depth.get('c')).toBe(2)
  })
  it('survives cycles and self parents', () => {
    const n = nestRows([row('x', 'y'), row('y', 'x'), row('s', 's')], parentOf, new Set(['x', 'y']))
    expect(n.rows.map((r) => r.id).sort()).toEqual(['s', 'x', 'y'])
  })
  it('computes the share of sub-items done', () => {
    const p = progressOfChildren(rows, parentOf, (r) => r.id === 'b')
    expect(p.get('a')).toBe(1)
    expect(p.get('b')).toBe(0)
  })
})
