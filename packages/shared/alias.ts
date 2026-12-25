import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('./src/', import.meta.url))

/** `@kardexia/shared` y `@kardexia/shared/<ruta>` apuntan al código fuente, sin compilar. Lo usan Vite y Vitest. */
export const sharedAlias = [
  { find: /^@kardexia\/shared$/, replacement: `${source}index.ts` },
  { find: /^@kardexia\/shared\/(.*)$/, replacement: `${source}$1` },
]
