/** Lo que comparten las funciones que gastan recursos de terceros: tamaño del cuerpo, sesión y topes diarios. */

export type Service = { url: string; key: string }
export type AuthUser = { id: string; email: string | null }

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

export class BodyTooLarge extends Error {}

/**
 * Lee el JSON sin pasar de `maxBytes`. Content-Length puede faltar o mentir, así que también
 * se cuenta lo que llega y se corta la lectura al pasarse.
 */
export async function readJsonLimited(req: Request, maxBytes: number): Promise<Record<string, unknown>> {
  const declared = Number(req.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > maxBytes) throw new BodyTooLarge()
  if (!req.body) throw new SyntaxError('empty body')

  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      reader.releaseLock()
      throw new BodyTooLarge()
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  const value: unknown = JSON.parse(new TextDecoder().decode(bytes))
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SyntaxError('not an object')
  return value as Record<string, unknown>
}

const DISCARD_BYTES = 12 * 1024 * 1024

/**
 * Supabase deja colgada la petición si se responde sin haber leído un cuerpo grande. Antes de contestar
 * se descarta lo que falte, trozo a trozo y sin guardarlo; pasado el tope se corta.
 */
export function discardingBody(handler: (req: Request) => Promise<Response>): (req: Request) => Promise<Response> {
  return async (req) => {
    const response = await handler(req)
    if (!req.body || req.body.locked) return response
    const reader = req.body.getReader()
    try {
      let size = 0
      while (size <= DISCARD_BYTES) {
        const { done, value } = await reader.read()
        if (done) return response
        size += value.byteLength
      }
      await reader.cancel()
    } catch {
      // El cliente cortó la subida: no queda nada que leer.
    }
    return response
  }
}

export function serviceHeaders(service: Service): Record<string, string> {
  return { apikey: service.key, Authorization: `Bearer ${service.key}`, 'Content-Type': 'application/json' }
}

/**
 * Quién llama, según Auth: comprueba firma, vigencia y que la sesión siga abierta. La clave pública
 * de la app también es un JWT válido, pero no es de nadie: devuelve null.
 */
export async function authUser(req: Request, service: Service, fetcher: Fetcher = fetch): Promise<AuthUser | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  const response = await fetcher(`${service.url}/auth/v1/user`, {
    headers: { apikey: service.key, Authorization: `Bearer ${token}` },
  })
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status >= 500) throw new Error(`auth ${response.status}`)
    return null
  }
  const user = (await response.json()) as { id?: unknown; email?: unknown; email_confirmed_at?: unknown }
  if (typeof user.id !== 'string' || !user.id) return null
  const confirmed = typeof user.email === 'string' && Boolean(user.email_confirmed_at)
  return { id: user.id, email: confirmed ? (user.email as string).trim().toLowerCase() : null }
}

/** Reserva usos del día. Si la base no responde es `unavailable`: sin tope comprobado no se gasta. */
export async function reserveQuota(
  service: Service,
  subject: string,
  limit: number,
  amount = 1,
  fetcher: Fetcher = fetch,
): Promise<number | 'limited' | 'unavailable'> {
  try {
    const response = await fetcher(`${service.url}/rest/v1/rpc/consume_daily_quota`, {
      method: 'POST',
      headers: serviceHeaders(service),
      body: JSON.stringify({ p_subject: subject, p_limit: limit, p_amount: amount }),
    })
    if (!response.ok) {
      console.error('quota', response.status)
      return 'unavailable'
    }
    const count: unknown = await response.json()
    return typeof count === 'number' ? count : 'limited'
  } catch (error) {
    console.error('quota', error instanceof Error ? error.message : 'unknown')
    return 'unavailable'
  }
}

/** Si la cuenta tiene PRO. Si no se puede comprobar cuenta como gratuita: todo sigue funcionando con el tope normal. */
export async function isPro(service: Service, userId: string, fetcher: Fetcher = fetch): Promise<boolean> {
  try {
    const response = await fetcher(`${service.url}/rest/v1/rpc/user_is_pro`, {
      method: 'POST',
      headers: serviceHeaders(service),
      body: JSON.stringify({ p_user: userId }),
    })
    if (!response.ok) {
      await response.body?.cancel()
      console.error('pro', response.status)
      return false
    }
    return (await response.json()) === true
  } catch (error) {
    console.error('pro', error instanceof Error ? error.message : 'unknown')
    return false
  }
}

/** Tope configurable por variable de entorno; un valor que no sea entero positivo se ignora. */
export function limitFrom(raw: string | undefined, fallback: number): number {
  const value = Number(raw?.trim() || Number.NaN)
  return Number.isInteger(value) && value > 0 ? value : fallback
}

/** Tope que un administrador edita en `app_settings`. Si no se puede leer se usa `fallback`: el escáner no se detiene por esto. */
export async function settingLimit(service: Service, key: string, fallback: number, fetcher: Fetcher = fetch): Promise<number> {
  try {
    const response = await fetcher(
      `${service.url}/rest/v1/app_settings?select=value_int&key=eq.${encodeURIComponent(key)}`,
      { headers: serviceHeaders(service) },
    )
    if (!response.ok) {
      await response.body?.cancel()
      console.error('settings', response.status)
      return fallback
    }
    const rows: unknown = await response.json()
    const value: unknown = Array.isArray(rows) ? rows[0]?.value_int : null
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback
  } catch (error) {
    console.error('settings', error instanceof Error ? error.message : 'unknown')
    return fallback
  }
}

function bearer(req: Request): string {
  return req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim() ?? ''
}

function jwtRole(token: string): unknown {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))) as { role?: unknown }).role
  } catch {
    return null
  }
}

/** Llamada de servidor a servidor. Mira el rol del JWT sin comprobar su firma: solo vale con `verify_jwt = true`. */
export function isServiceCall(req: Request, serviceKey: string): boolean {
  const token = bearer(req)
  return token !== '' && (token === serviceKey || jwtRole(token) === 'service_role')
}

/** Administrador con la sesión abierta: Auth valida el token y la base dice si está en `app_admins`. */
export async function isAdmin(req: Request, service: Service, fetcher: Fetcher = fetch): Promise<boolean> {
  if (!(await authUser(req, service, fetcher))) return false
  // `is_admin()` usa auth.uid(): va con el token de la persona, no con la clave de servicio.
  const response = await fetcher(`${service.url}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers: { apikey: service.key, Authorization: `Bearer ${bearer(req)}`, 'Content-Type': 'application/json' },
    body: '{}',
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`is_admin ${response.status}`)
  }
  return (await response.json()) === true
}

const APP_ORIGINS = new Set(['https://kardexia.app', 'https://www.kardexia.app', 'https://app-tcg-one.vercel.app'])

/** CORS solo para la app; a cualquier otro sitio no se le manda el permiso. */
export function appCors(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const allowed = APP_ORIGINS.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
  if (!allowed) return { Vary: 'Origin' }
  return {
    Vary: 'Origin',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
}

/** Enlace externo utilizable: `https://` con dominio y sin usuario ni contraseña. Cualquier otro da null. */
export function httpsUrl(value: unknown, max = 500): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (text.length > max || !/^https:\/\//i.test(text)) return null
  try {
    const url = new URL(text)
    return url.hostname.includes('.') && !url.username && !url.password ? text : null
  } catch {
    return null
  }
}
