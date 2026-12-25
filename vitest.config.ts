import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 120_000,
    hookTimeout: 120_000,
    setupFiles: ['./vitest.setup.ts'],
    // El resto usa `node:test`: lo corre `npm run test:node`.
    include: ['src/features/**/*.test.ts'],
  },
})
