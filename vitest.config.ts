import { defineConfig } from 'vitest/config'

// Unit tests cover pure logic only (no DOM rendering).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['app/**/*.test.{ts,tsx}', 'src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
    // rollout/ proves that an OLDER reader refuses a NEWER format: it only passes against an older ref, so it
    // runs from `npm run check:rollout -- <ref>` in a worktree of that ref, never here.
    exclude: ['**/node_modules/**', 'rollout/**', '.rollout-worktree/**'],
  },
})
