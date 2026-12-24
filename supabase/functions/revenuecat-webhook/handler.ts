import { BodyTooLarge, readJsonLimited } from '../_shared/guard.ts'
import { mapEvent, type StoreEvent, type TransferEvent } from './events.ts'

const MAX_BODY = 256 * 1024

/** Escrituras en la base. Devuelven `applied`, `duplicate`, `stale`… según lo que pasó. */
export type StoreDatabase = {
  apply(event: StoreEvent): Promise<string>
  transfer(event: TransferEvent): Promise<string>
}

export type Config = {
  secret: string | undefined
  allowSandbox: string | undefined
  /** Nulo si faltan las variables de Supabase. */
  database: StoreDatabase | null
}

/** Compara los resúmenes completos, así el tiempo no depende de cuántos caracteres coinciden ni del largo. */
export async function sameSecret(received: string, expected: string): Promise<boolean> {
  const digest = async (value: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
  const [a, b] = await Promise.all([digest(received), digest(expected)])
  let difference = 0
  for (let index = 0; index < a.length; index += 1) difference |= a[index]! ^ b[index]!
  return difference === 0
}

export async function handleWebhook(req: Request, config: Config): Promise<Response> {
  if (req.method !== 'POST') return new Response('method', { status: 405 })
  const secret = config.secret?.trim()
  if (!secret || !config.database) return new Response('not configured', { status: 503 })
  if (!(await sameSecret(req.headers.get('Authorization')?.trim() ?? '', secret))) {
    return new Response('unauthorized', { status: 401 })
  }

  let body: Record<string, unknown>
  try {
    body = await readJsonLimited(req, MAX_BODY)
  } catch (error) {
    return new Response('body', { status: error instanceof BodyTooLarge ? 413 : 400 })
  }

  const mapped = mapEvent(body, config.allowSandbox?.trim() === 'true')
  if (mapped.kind === 'ignored') return Response.json({ received: true, result: `ignored:${mapped.reason}` })
  if (mapped.kind === 'invalid') {
    // Un 400 queda a la vista en el panel de RevenueCat: casi siempre es una compra hecha sin `logIn(auth.users.id)`.
    console.error('revenuecat-webhook invalid', mapped.reason)
    return new Response(mapped.reason, { status: 400 })
  }

  try {
    const result =
      mapped.kind === 'transfer' ? await config.database.transfer(mapped.event) : await config.database.apply(mapped.event)
    return Response.json({ received: true, result })
  } catch (error) {
    // Con un 500 RevenueCat vuelve a mandar el aviso.
    console.error('revenuecat-webhook', error instanceof Error ? error.message : 'unknown')
    return new Response('retry', { status: 500 })
  }
}
