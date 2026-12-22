import { createClient } from '@supabase/supabase-js'

function readEnv(name: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string | undefined {
  const viteValue = import.meta.env?.[name]
  const nodeValue = typeof process !== 'undefined' ? process.env?.[name] : undefined
  const value = (viteValue ?? nodeValue)?.trim()
  return value || undefined
}

function requiredEnv(name: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY'): string {
  const value = readEnv(name)
  if (!value) {
    throw new Error(
      `Falta ${name}. Copia .env.example a .env.local y completa la URL del proyecto y la clave pública.`,
    )
  }
  return value
}

const url = requiredEnv('VITE_SUPABASE_URL')
const anonKey = requiredEnv('VITE_SUPABASE_ANON_KEY')

if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/i.test(url)) {
  throw new Error(
    'VITE_SUPABASE_URL debe ser la URL del proyecto (https://<ref>.supabase.co), sin /rest/v1 ni barra de ruta.',
  )
}

if (anonKey.includes('service_role')) {
  throw new Error(
    'VITE_SUPABASE_ANON_KEY parece una service role. Usa la clave pública (anon o publishable).',
  )
}

export const supabase = createClient(url, anonKey)
