import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The reference product's name must not appear in anything this app ships. It is easy to reintroduce: a
 * placeholder, a tooltip, an export filename, a comment copied from a screenshot. This walks the shipped tree
 * and fails on any occurrence, so the answer is a check rather than someone remembering to grep.
 */
const ROOT = new URL('..', import.meta.url).pathname
const SKIP = new Set(['node_modules', '.git', 'dist', 'coverage', 'downloads'])
const TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|css|html|json|md|txt|svg|yml|yaml)$/
// Built from parts so this file does not match itself.
const NAME = new RegExp(['no', 'tion'].join(''), 'i')

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry) || entry === 'branding.test.ts') continue
    const path = join(dir, entry)
    const info = statSync(path)
    if (info.isDirectory()) walk(path, out)
    else if (TEXT.test(entry)) out.push(path)
  }
  return out
}

describe('branding', () => {
  it('ships no trace of the reference product in the app source', () => {
    const hits: string[] = []
    for (const path of walk(join(ROOT, 'src')).concat(walk(join(ROOT, 'app')))) {
      const text = readFileSync(path, 'utf8')
      text.split('\n').forEach((line, i) => {
        if (NAME.test(line)) hits.push(`${relative(ROOT, path)}:${i + 1}`)
      })
    }
    for (const file of ['index.html', 'package.json']) {
      const text = readFileSync(join(ROOT, file), 'utf8')
      text.split('\n').forEach((line, i) => {
        if (NAME.test(line)) hits.push(`${file}:${i + 1}`)
      })
    }
    expect(hits).toEqual([])
  })
})
