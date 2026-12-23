import { createClient } from '@supabase/supabase-js'

// Cada variable se nombra completa: con `import.meta.env[name]`, Vite copia todas las `VITE_*` al bundle público.
const viteEnv = {
  VITE_SUPABASE_URL: import.meta.env?.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: import.meta.env?.VITE_SUPABASE_ANON_KEY,
}

function requiredEnv(name: keyof typeof viteEnv): string {
  const nodeValue = typeof process !== 'undefined' ? process.env?.[name] : undefined
  const value = (viteEnv[name] ?? nodeValue)?.trim()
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

/**
 * PKCE: tras entrar con Google la URL trae un código de un solo uso y no el token de la sesión. El código solo
 * sirve en el navegador que empezó, así que un correo de confirmación abierto en otro equipo pide iniciar sesión.
 */
export const supabase = createClient(url, anonKey, { auth: { flowType: 'pkce' } })
