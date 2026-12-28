const OFFLINE = 'Sin conexión. Revisa tu internet e inténtalo otra vez.'
const SLOW = 'La conexión tardó demasiado. Inténtalo otra vez.'
const CATALOG = 'El catálogo no respondió. Inténtalo otra vez.'
const SESSION = 'Tu sesión venció. Vuelve a iniciar sesión.'
const MEMORY = 'El teléfono se quedó sin memoria al leer la foto. Intenta de nuevo.'

/** Palabras que solo aparecen en los mensajes en inglés de Postgres, Supabase, la red o el propio JavaScript. */
const TECHNICAL =
  /\b(?:the|is|not|failed|failure|invalid|undefined|null|violates|permission|denied|could|cannot|unexpected|aborted|fetch|network|column|relation|duplicate|missing|expected|request|json|object|property|bucket|returned|status code|internal server)\b/i

/**
 * El mensaje para la pantalla. Los textos propios ya vienen en español y se muestran tal cual; los técnicos en inglés
 * nunca se muestran: se traducen si se reconocen y, si no, sale `fallback`, que dice qué no se pudo hacer.
 */
export function friendlyError(error: unknown, fallback: string): string {
  const row = (error && typeof error === 'object' ? error : {}) as { name?: unknown; message?: unknown }
  if (row.name === 'TimeoutError' || row.name === 'AbortError') return SLOW
  const message = typeof row.message === 'string' ? row.message.trim() : ''
  if (!message) return fallback
  if (/memory|allocation|quotaexceeded/i.test(message)) return MEMORY
  if (/network request failed|failed to fetch|network ?error|load failed|fetch failed/i.test(message)) return OFFLINE
  if (/timed? ?out|aborted/i.test(message)) return SLOW
  if (/\bjwt\b|refresh token|session missing/i.test(message)) return SESSION
  if (/^(?:TCGdex|TCGCSV|HTTP) \d{3}$/i.test(message)) return CATALOG
  return TECHNICAL.test(message) ? fallback : message
}
