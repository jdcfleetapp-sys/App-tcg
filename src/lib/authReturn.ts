const RETURN_KEY = 'app-tcg.authReturn.v1'
const RETURN_TTL_MS = 15 * 60 * 1000

/** Se llama justo antes de salir hacia Google: al volver se abre la misma pantalla. */
export function rememberReturnPath(): void {
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify({ path: window.location.pathname, at: Date.now() }))
  } catch {
    // Sin almacenamiento se vuelve a Explorar.
  }
}

/** Ruta a la que hay que volver, o null. Google siempre regresa a `/` con `code` o `error` en la URL. */
export function returnPath(saved: string | null, location: { pathname: string; search: string }, now = Date.now()): string | null {
  const query = new URLSearchParams(location.search)
  if (location.pathname !== '/' || !(query.has('code') || query.has('error'))) return null
  try {
    const row = JSON.parse(saved ?? 'null') as { path?: unknown; at?: unknown } | null
    if (typeof row?.path !== 'string' || typeof row.at !== 'number' || now - row.at > RETURN_TTL_MS) return null
    // Una sola diagonal al inicio: `//sitio` sería otro dominio.
    return /^\/(?![/\\])/.test(row.path) ? row.path : null
  } catch {
    return null
  }
}

/**
 * Se llama antes de cargar la app y conserva `code`: el cliente de Supabase todavía tiene que canjearlo,
 * y él mismo lo quita de la URL.
 */
export function restoreReturnPath(): void {
  let saved: string | null = null
  try {
    saved = sessionStorage.getItem(RETURN_KEY)
    sessionStorage.removeItem(RETURN_KEY)
  } catch {
    return
  }
  const path = returnPath(saved, window.location)
  if (path) history.replaceState(history.state, '', path + window.location.search + window.location.hash)
}
