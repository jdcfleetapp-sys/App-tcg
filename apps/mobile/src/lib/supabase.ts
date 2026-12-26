import './polyfills'
import { createClient } from '@supabase/supabase-js'
import { AppState } from 'react-native'
import { secureSessionStorage } from './secureSessionStorage'

// Expo solo incrusta `EXPO_PUBLIC_*` cuando se leen con el nombre completo, no con `process.env[name]`.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? ''
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? ''

/** Null si falta configurar `apps/mobile/.env`: la app abre y lo explica en vez de cerrarse. */
export const supabaseConfigError: string | null = !url || !anonKey
  ? 'Falta configurar Supabase. Copia apps/mobile/.env.example a apps/mobile/.env y completa la URL y la clave pública.'
  : !/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/i.test(url)
    ? 'EXPO_PUBLIC_SUPABASE_URL debe ser la URL del proyecto (https://<ref>.supabase.co), sin /rest/v1 ni barra de ruta.'
    : anonKey.includes('service_role')
      ? 'EXPO_PUBLIC_SUPABASE_ANON_KEY parece una service role. Usa la clave pública (anon o publishable).'
      : null

export const supabase = createClient(supabaseConfigError ? 'https://sin-configurar.supabase.co' : url, anonKey || 'sin-configurar', {
  auth: {
    storage: secureSessionStorage,
    autoRefreshToken: true,
    persistSession: true,
    // PKCE: Google vuelve con un código de un solo uso. El flujo implícito (tokens en el fragmento) se sigue aceptando.
    flowType: 'pkce',
    // Android e iOS no tienen una URL de la que leer la sesión.
    detectSessionInUrl: false,
  },
})

// Con la app en segundo plano el sistema congela los temporizadores: el token se renueva al volver.
AppState.addEventListener('change', (state) => {
  if (supabaseConfigError) return
  if (state === 'active') supabase.auth.startAutoRefresh()
  else supabase.auth.stopAutoRefresh()
})
