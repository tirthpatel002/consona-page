import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// The reference product's name must not appear anywhere in this package: code, comments, identifiers,
// UI strings, docs, tests or fixtures. The needle is assembled from character codes so that this file
// does not trip its own check.
const BANNED = String.fromCharCode(110, 111, 116, 105, 111, 110)

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '.vite', '.turbo'])
const CHECKED = /\.(ts|tsx|js|mjs|cjs|json|md|css|html|txt|yml|yaml)$/

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) walk(full, out)
    else if (CHECKED.test(entry)) out.push(full)
  }
  return out
}

describe('brand guard', () => {
  it('names no reference product anywhere in the repository', () => {
    const root = process.cwd()
    const offenders = walk(root)
      .filter((file) => readFileSync(file, 'utf8').toLowerCase().includes(BANNED))
      .map((file) => relative(root, file))
    expect(offenders).toEqual([])
  })
})
