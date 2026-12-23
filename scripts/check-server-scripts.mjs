/**
 * Comprueba que el snapshot diario arranque como en GitHub Actions: sin `VITE_*` ni `.env.local`.
 * Si algún import llega al cliente web, falla al cargar; si todo está bien, llega a pedir SUPABASE_URL.
 * No toca la red ni la base. Corre en `npm run build`.
 */
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(VITE_|SUPABASE_)/i.test(name)))
const result = spawnSync(
  process.execPath,
  [resolve(root, 'node_modules/tsx/dist/cli.mjs'), 'scripts/daily-price-snapshot.ts', '--dry-run'],
  { cwd: root, env, encoding: 'utf8', timeout: 60_000 },
)
const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()

if (output !== 'Falta SUPABASE_URL.') {
  console.error('scripts/daily-price-snapshot.ts no arranca sin las variables del frontend.')
  console.error('Revisa si algo que importa (por ejemplo src/engine/priceEngine.ts) llega a src/lib/supabase.ts.\n')
  console.error(output || result.error?.message || 'Sin salida.')
  process.exit(1)
}
console.log('Snapshot diario: carga sin el cliente web.')
