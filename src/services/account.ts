import { safeGetItem, safeSetItem } from '../lib/storage'
import { supabase } from '../lib/supabase'

const DELETED_KEY = 'kardexia.account-deleted'
const THEME_KEY = 'app-tcg.theme'
const TIMEOUT_MS = 60_000

/** Borra la cuenta en el servidor y todo rastro en este navegador, y vuelve a cargar la app en Explorar. */
export async function deleteMyAccount(): Promise<void> {
  // Sin reintento automático: si la respuesta se pierde, la cuenta puede estar ya borrada.
  const { error } = await supabase.functions.invoke('delete-account', {
    body: { confirm: 'ELIMINAR' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (error) throw new Error(await failureText(error))

  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
  // El tema es del dispositivo, no de la cuenta.
  const theme = safeGetItem(THEME_KEY)
  try {
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem(DELETED_KEY, '1')
  } catch {
    // La cuenta ya no existe aunque el navegador bloquee el almacenamiento.
  }
  if (theme) safeSetItem(THEME_KEY, theme)
  // Carga completa: así tampoco queda nada de la cuenta en memoria.
  window.location.replace('/explorar')
}

async function failureText(error: unknown): Promise<string> {
  const response = (error as { context?: unknown }).context
  if (response instanceof Response) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    if (typeof body?.error === 'string') return body.error
  }
  return 'No pude eliminar la cuenta. Revisa tu conexión e inténtalo otra vez.'
}

export function wasAccountDeleted(): boolean {
  try {
    return sessionStorage.getItem(DELETED_KEY) === '1'
  } catch {
    return false
  }
}

export function forgetAccountDeleted(): void {
  try {
    sessionStorage.removeItem(DELETED_KEY)
  } catch {
    // Solo es un aviso.
  }
}
