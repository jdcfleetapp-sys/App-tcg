/** Página a la que llega el correo de recuperación. Tiene que estar en Supabase → Authentication → Redirect URLs. */
export const RECOVERY_PATH = '/restablecer-contrasena'

export type RecoveryLink = { onPath: boolean; hasCode: boolean; hasError: boolean; tokenHash: string | null }

/** Lo que trae la dirección al abrir la app. Supabase manda los errores después de `#` y el código después de `?`. */
export function recoveryLink(location: { pathname: string; search: string; hash: string }): RecoveryLink {
  const query = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''))
  const onPath = location.pathname.replace(/\/+$/, '') === RECOVERY_PATH
  return {
    onPath,
    hasCode: query.has('code'),
    hasError: query.has('error') || hash.has('error'),
    tokenHash: onPath && query.get('type') === 'recovery' ? query.get('token_hash') : null,
  }
}
