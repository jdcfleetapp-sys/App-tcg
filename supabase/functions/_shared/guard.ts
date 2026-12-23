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

/** Tope configurable por variable de entorno; un valor que no sea entero positivo se ignora. */
export function limitFrom(raw: string | undefined, fallback: number): number {
  const value = Number(raw?.trim() || Number.NaN)
  return Number.isInteger(value) && value > 0 ? value : fallback
}
