/**
 * Pista inmediata, sin esperar a Supabase: hay una sesión guardada o se vuelve de Google con el código por canjear.
 * Evita que quien ya tiene cuenta vea la portada un instante al abrir `/`.
 */
export function mayHaveSession(): boolean {
  if (new URLSearchParams(window.location.search).has('code')) return true
  try {
    return Object.keys(localStorage).some((key) => /^sb-.+-auth-token$/.test(key))
  } catch {
    return false
  }
}
