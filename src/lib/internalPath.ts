export const INTERNAL_PATH_MAX = 300

/**
 * Rutas que puede abrir un aviso: solo dentro de la app. Misma regla que los CHECK de `action_url` (`029`):
 * empieza con `/`, sin `//`, y sin `\`, espacios ni comillas, que el navegador podría leer como otro sitio.
 */
export function internalPath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > INTERNAL_PATH_MAX) return null
  return /^\/[^\s<>"\\]*$/.test(value) && !value.includes('//') ? value : null
}
