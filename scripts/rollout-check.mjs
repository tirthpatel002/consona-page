#!/usr/bin/env node
// Runs rollout/rollout.test.ts against an older ref, in a throwaway worktree. See rollout/README.md.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ref = process.argv[2]
if (!ref) {
  console.error('usage: npm run check:rollout -- <ref>   (a tag, branch or commit of an older build)')
  process.exit(2)
}
const root = resolve(import.meta.dirname, '..')
const worktree = join(root, '.rollout-worktree')

const run = (command, args, cwd = root) =>
  execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, CI: '1' } })

try {
  if (existsSync(worktree)) rmSync(worktree, { recursive: true, force: true })
  run('git', ['worktree', 'add', '--detach', worktree, ref])
  const modules = join(worktree, 'node_modules')
  if (!existsSync(modules)) symlinkSync(join(root, 'node_modules'), modules, 'dir')
  // The older tree's vitest config only looks in src/, so the test is copied there with its import adjusted.
  const source = readFileSync(join(root, 'rollout/rollout.test.ts'), 'utf8')
  const target = join(worktree, 'src/rollout-check.test.ts')
  mkdirSync(join(worktree, 'src'), { recursive: true })
  writeFileSync(target, source.replace("from '../src/editor/core'", "from './editor/core'"))
  console.log(`\nrollout check: ${ref} reading a format-3 document\n`)
  run('npx', ['vitest', 'run', 'src/rollout-check.test.ts'], worktree)
  console.log('\nrollout check passed: the older reader refused the newer document and kept it intact.')
} finally {
  try {
    run('git', ['worktree', 'remove', '--force', worktree])
  } catch {
    rmSync(worktree, { recursive: true, force: true })
  }
}
