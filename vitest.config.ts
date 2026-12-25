import { defineConfig } from 'vitest/config'
import { sharedAlias } from './packages/shared/alias'

export default defineConfig({
  resolve: { alias: sharedAlias },
  test: {
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
    setupFiles: ['./vitest.setup.ts'],
    // El resto usa `node:test`: lo corre `npm run test:node`.
    include: ['src/features/**/*.test.ts'],
  },
})
