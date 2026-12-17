import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

type Env = {
  VITE_SUPABASE_URL: string
  VITE_SUPABASE_ANON_KEY: string
}

function loadEnv(filePath: string): Env {
  const text = readFileSync(filePath, 'utf8')
  const values = new Map<string, string>()

  for (const rawLine of text.split(/\r?\n/)) {
    let line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('export ')) line = line.slice('export '.length).trim()
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    values.set(key, value)
  }

  const url = values.get('VITE_SUPABASE_URL') ?? ''
  const anonKey = values.get('VITE_SUPABASE_ANON_KEY') ?? ''
  if (!url || !anonKey) {
    throw new Error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en .env.local.')
  }
  return { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anonKey }
}

function isRlsRejection(code: string, message: string): boolean {
  return (
    code === '42501' &&
    /row-level security|row level security|seguridad de nivel de fila/i.test(message)
  )
}

async function main() {
  const env = loadEnv(resolve(process.cwd(), '.env.local'))
  const host = new URL(env.VITE_SUPABASE_URL).host
  console.log(`Proyecto: ${host}`)
  console.log('Clave: publishable / anon (no se imprime)')

  const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })

  async function readTable(table: 'card_prices_cache' | 'sealed_products', column: string) {
    let lastMessage = 'sin respuesta'
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const { data, error } = await supabase.from(table).select(column).limit(5)
      if (!error) {
        console.log(`SELECT ${table}: OK (${data?.length ?? 0} filas en la muestra)`)
        return
      }
      lastMessage = `${error.code ?? 'sin código'} ${error.message}`
      const retry = /schema cache|PGRST205/i.test(error.message)
      if (!retry || attempt === 5) break
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 1000 * attempt))
    }
    throw new Error(`SELECT ${table} falló: ${lastMessage}`)
  }

  await readTable('card_prices_cache', 'card_id,name_en')
  await readTable('sealed_products', 'id,product_name')

  const slug = `rls-probe-${Date.now()}`
  const { error } = await supabase.from('binders').insert({
    user_id: '00000000-0000-0000-0000-000000000000',
    name: 'Sonda RLS',
    share_slug: slug,
  })

  if (!error) {
    throw new Error('INSERT en binders sin sesión no fue rechazado.')
  }

  const code = error.code ?? ''
  const message = error.message ?? ''
  console.log('INSERT binders sin auth:')
  console.log(`  code: ${code}`)
  console.log(`  message: ${message}`)
  if (error.details) console.log(`  details: ${error.details}`)
  if (error.hint) console.log(`  hint: ${error.hint}`)

  if (!isRlsRejection(code, message)) {
    throw new Error('El rechazo no es un error de RLS.')
  }

  console.log('INSERT binders sin auth: RECHAZADO por RLS')
  console.log('verify:db OK')
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`verify:db FALLÓ: ${message}`)
  process.exit(1)
})
