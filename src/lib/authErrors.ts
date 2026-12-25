/** Mínimo que acepta Kardexia. Supabase puede exigir más: en ese caso manda su respuesta. */
export const MIN_PASSWORD = 6

const DEFAULT = 'No pude completar la operación. Intenta otra vez en unos minutos.'
const OFFLINE = 'No pude conectarme. Revisa tu conexión e intenta otra vez.'
const INVALID_EMAIL = 'Escribe un correo válido.'
const EXPIRED_LINK = 'El enlace ya no sirve: venció o ya se usó. Pide otro.'
const OTHER_BROWSER = 'Abre el enlace en el mismo navegador donde lo pediste, o pide otro.'
const SIGN_IN_AGAIN = 'Tu sesión venció. Vuelve a iniciar sesión.'
const TOO_MANY = 'Hiciste demasiados intentos. Espera unos minutos y prueba otra vez.'
const EMAIL_LIMIT = 'Ya se enviaron varios correos. Espera unos minutos antes de pedir otro.'
const ALREADY_USED = 'Ese correo ya tiene cuenta. Inicia sesión.'
const SAME_PASSWORD = 'La contraseña nueva debe ser distinta de la anterior.'
const LEAKED_PASSWORD = 'Esa contraseña es fácil de adivinar o apareció en una filtración. Elige otra.'
const MIXED_PASSWORD = 'La contraseña necesita más variedad: combina mayúsculas, minúsculas, números y símbolos.'

const BY_CODE: Record<string, string> = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  user_not_found: 'No encontré esa cuenta.',
  email_not_confirmed: 'Falta confirmar tu correo. Abre el enlace que te enviamos y luego inicia sesión.',
  provider_email_needs_verification: 'Falta confirmar tu correo. Abre el enlace que te enviamos y luego inicia sesión.',
  email_exists: ALREADY_USED,
  user_already_exists: ALREADY_USED,
  identity_already_exists: ALREADY_USED,
  email_address_invalid: INVALID_EMAIL,
  email_address_not_authorized: 'No puedo enviar correos a esa dirección. Usa otra o entra con Google.',
  signup_disabled: 'Por ahora no se pueden crear cuentas nuevas.',
  email_provider_disabled: 'Por ahora no se puede entrar con correo. Usa Google.',
  user_banned: 'Esta cuenta está suspendida.',
  same_password: SAME_PASSWORD,
  otp_expired: EXPIRED_LINK,
  flow_state_expired: EXPIRED_LINK,
  flow_state_not_found: EXPIRED_LINK,
  bad_code_verifier: OTHER_BROWSER,
  pkce_code_verifier_not_found: OTHER_BROWSER,
  session_not_found: SIGN_IN_AGAIN,
  session_expired: SIGN_IN_AGAIN,
  refresh_token_not_found: SIGN_IN_AGAIN,
  refresh_token_already_used: SIGN_IN_AGAIN,
  bad_jwt: SIGN_IN_AGAIN,
  no_authorization: SIGN_IN_AGAIN,
  reauthentication_needed: 'Por seguridad, vuelve a iniciar sesión antes de cambiar la contraseña.',
  over_request_rate_limit: TOO_MANY,
  over_email_send_rate_limit: EMAIL_LIMIT,
  captcha_failed: 'No pude comprobar que eres una persona. Intenta otra vez.',
  bad_oauth_state: 'No se completó el acceso. Intenta otra vez.',
  bad_oauth_callback: 'No se completó el acceso. Intenta otra vez.',
  request_timeout: OFFLINE,
}

/** Mensajes de Supabase que llegan sin código, o con uno demasiado general. */
const BY_MESSAGE: [RegExp, string][] = [
  [/invalid login|invalid credentials/, 'Correo o contraseña incorrectos.'],
  [/already (?:been )?registered|already exists/, ALREADY_USED],
  [/email not confirmed/, 'Falta confirmar tu correo. Abre el enlace que te enviamos y luego inicia sesión.'],
  [/different from the old password/, SAME_PASSWORD],
  [/code verifier/, OTHER_BROWSER],
  [/(?:link|token|otp).*(?:invalid|expired)|flow state/, EXPIRED_LINK],
  [/session.*(?:missing|expired|not found)|refresh token|jwt/, SIGN_IN_AGAIN],
  [/email.*(?:invalid|format)|(?:validate|valid) email/, INVALID_EMAIL],
  [/signups? not allowed|signups? (?:is |are )?disabled/, 'Por ahora no se pueden crear cuentas nuevas.'],
  [/email rate limit/, EMAIL_LIMIT],
  [/rate limit|too many requests/, TOO_MANY],
  [/error sending/, 'No pude enviar el correo. Intenta otra vez en unos minutos.'],
  [/failed to fetch|networkerror|network request failed|load failed|timed? ?out/, OFFLINE],
  [/provide.*password|valid password/, 'Escribe tu contraseña.'],
]

const PROVIDER_CODES = new Set(['provider_disabled', 'oauth_provider_not_supported', 'validation_failed'])

function shortPassword(min: number): string {
  return `La contraseña debe tener al menos ${min} caracteres.`
}

function weakPassword(text: string, reasons: unknown): string {
  const has = (reason: string) => Array.isArray(reasons) && reasons.includes(reason)
  if (has('pwned') || /known to be weak|easy to guess|leaked|pwned|compromised/.test(text)) return LEAKED_PASSWORD
  const min = /at least (\d+) characters/.exec(text)
  if (min) return shortPassword(Number(min[1]))
  if (has('characters') || /at least one character|should contain/.test(text)) return MIXED_PASSWORD
  return has('length') ? 'La contraseña es muy corta. Usa una más larga.' : 'Esa contraseña es muy débil. Usa una más larga y variada.'
}

/**
 * Error de Supabase Auth en español. Lo que no se reconoce da un texto general: nunca se muestra el original en inglés.
 * `provider` es el nombre del botón con el que se intentó entrar.
 */
export function friendlyAuthError(error: unknown, provider?: string): string {
  const row = (error && typeof error === 'object' ? error : { message: error }) as Record<string, unknown>
  const code = typeof row.code === 'string' ? row.code : ''
  const text = typeof row.message === 'string' ? row.message.toLowerCase() : ''

  if (/provider is not enabled|unsupported provider/.test(text) || (provider && PROVIDER_CODES.has(code))) {
    return `${provider ?? 'Ese proveedor'} todavía no está habilitado en Kardexia. Entra con correo${provider === 'Google' ? '' : ' o con Google'}.`
  }
  const wait = /only request this after (\d+) seconds?/.exec(text)
  if (wait) return `Espera ${wait[1]} ${wait[1] === '1' ? 'segundo' : 'segundos'} antes de intentarlo otra vez.`
  if (code === 'weak_password' || /password.*(?:weak|at least|should contain|leaked|pwned|compromised)/.test(text)) {
    return weakPassword(text, row.reasons)
  }
  if (Object.hasOwn(BY_CODE, code)) return BY_CODE[code]!
  const known = BY_MESSAGE.find(([pattern]) => pattern.test(text))
  if (known) return known[1]
  if (row.status === 429) return TOO_MANY
  if (row.name === 'AuthRetryableFetchError') return OFFLINE
  return DEFAULT
}

/** Qué falta en la contraseña nueva, o null si se puede enviar. */
export function newPasswordError(password: string, confirmation: string): string | null {
  if (password.length < MIN_PASSWORD) return shortPassword(MIN_PASSWORD)
  return password === confirmation ? null : 'Las contraseñas no coinciden.'
}
