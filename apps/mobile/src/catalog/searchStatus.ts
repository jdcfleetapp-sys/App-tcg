/** Una búsqueda vieja se cancela al seguir escribiendo o al cambiar de filtro. Eso no es un fallo de red. */
export function isCanceledSearch(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name
  if (name === 'AbortError') return true
  const message = error instanceof Error ? error.message : String(error ?? '')
  return /fetch request has been canceled|request has been cancelled|the user aborted|aborted a request/i.test(message)
}

export function isTimeoutSearch(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name
  if (name === 'TimeoutError') return true
  const message = error instanceof Error ? error.message : String(error ?? '')
  return /signal timed out|se agotó el tiempo|timeout/i.test(message)
}

/** Mensaje para la pantalla. `null` significa que no hay que pintar error ni el vacío de «ninguna carta». */
export function searchFailureMessage(error: unknown, stale: boolean): string | null {
  if (stale || isCanceledSearch(error)) return stale ? null : 'La búsqueda tardó demasiado. Inténtalo otra vez.'
  if (isTimeoutSearch(error)) return 'La búsqueda tardó demasiado. Inténtalo otra vez.'
  const message = error instanceof Error ? error.message : ''
  if (/network request failed|failed to fetch|network error|load failed/i.test(message) || error instanceof TypeError) {
    return 'Sin conexión. Revisa tu internet e inténtalo otra vez.'
  }
  if (/^(TCGdex|TCGCSV|HTTP) \d{3}$/i.test(message) || /TCGdex respondió/i.test(message)) {
    return 'El catálogo no respondió. Inténtalo otra vez.'
  }
  return 'No pude buscar cartas. Inténtalo otra vez.'
}
