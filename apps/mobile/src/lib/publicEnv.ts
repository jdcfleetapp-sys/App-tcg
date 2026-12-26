/** Mensaje estable: no incluye la URL ni la clave. */
export const SUPABASE_URL_ERROR =
  'EXPO_PUBLIC_SUPABASE_URL debe ser la URL del proyecto (https://<ref>.supabase.co), sin /rest/v1 ni barra de ruta.'

export const SUPABASE_MISSING_ERROR =
  'Falta configurar Supabase. Copia apps/mobile/.env.example a apps/mobile/.env y completa la URL y la clave pública.'

export const SUPABASE_SERVICE_ROLE_ERROR =
  'EXPO_PUBLIC_SUPABASE_ANON_KEY parece una service role. Usa la clave pública (anon o publishable).'

/** Quita espacios y comillas envolventes que a veces deja el CLI o PowerShell. */
export function normalizePublicEnvValue(value: string | undefined): string {
  let next = (value ?? '').trim()
  if (next.length >= 2) {
    const wrapped =
      (next.startsWith('"') && next.endsWith('"')) || (next.startsWith("'") && next.endsWith("'"))
    if (wrapped) next = next.slice(1, -1).trim()
  }
  return next
}

/** Igual que `normalizePublicEnvValue`, y además quita diagonales finales. */
export function normalizeSupabaseUrl(value: string | undefined): string {
  return normalizePublicEnvValue(value).replace(/\/+$/, '')
}

export function supabaseConfigErrorFrom(urlRaw: string | undefined, anonRaw: string | undefined): string | null {
  const url = normalizeSupabaseUrl(urlRaw)
  const anonKey = normalizePublicEnvValue(anonRaw)
  if (!url || !anonKey) return SUPABASE_MISSING_ERROR
  if (!url.startsWith('https://')) return SUPABASE_URL_ERROR
  if (/supabase\.com\/dashboard/i.test(url)) return SUPABASE_URL_ERROR
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/i.test(url)) return SUPABASE_URL_ERROR
  if (anonKey.includes('service_role')) return SUPABASE_SERVICE_ROLE_ERROR
  return null
}
