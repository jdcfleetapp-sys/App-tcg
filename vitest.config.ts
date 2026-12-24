import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/features/import/**/*.test.ts', 'src/features/profile/**/*.test.ts', 'src/features/scanner/**/*.test.ts', 'src/features/search/**/*.test.ts', 'src/features/binders/**/*.test.ts', 'src/features/market/**/*.test.ts', 'src/features/notifications/**/*.test.ts', 'src/features/subscription/**/*.test.ts'],
  },
})
