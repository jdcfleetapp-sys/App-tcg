/** Traducción de los avisos de RevenueCat a lo que guarda la base. Sin red ni Deno, para poder probarla. */

/** Convenciones fijas de la app móvil. El SKU (`kardexia_pro_monthly`) no se exige: Google lo manda como `sku:plan`. */
export const ENTITLEMENT = 'kardexia_pro'

export type StoreProvider = 'apple' | 'google'

export type StoreEvent = {
  provider: StoreProvider
  eventId: string
  eventType: string
  eventAt: string
  userId: string
  externalId: string
  productId: string | null
  environment: 'production' | 'sandbox'
  status: 'active' | 'past_due' | 'canceled' | 'expired' | 'paused'
  periodEnd: string
  /** `null`: se conserva lo que ya estaba guardado. */
  cancelAtPeriodEnd: boolean | null
  /** Reembolso: quita PRO en el acto. */
  revoke: boolean
}

export type TransferEvent = { provider: StoreProvider; eventId: string; eventAt: string; from: string[]; to: string[] }

export type Mapped =
  | { kind: 'subscription'; event: StoreEvent }
  | { kind: 'transfer'; event: TransferEvent }
  /** No aplica a Kardexia. Se contesta 200 para que no lo repitan. */
  | { kind: 'ignored'; reason: string }
  | { kind: 'invalid'; reason: string }

const STORES: Record<string, StoreProvider> = { APP_STORE: 'apple', MAC_APP_STORE: 'apple', PLAY_STORE: 'google' }
const ACTIVATE = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE', 'REFUND_REVERSED'])
const HANDLED = new Set([...ACTIVATE, 'CANCELLATION', 'EXPIRATION', 'SUBSCRIPTION_PAUSED', 'BILLING_ISSUE'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null)

function time(value: unknown): string | null {
  if (typeof value !== 'number' || !(value > 0)) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

const uuids = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && UUID.test(id)).map((id) => id.toLowerCase()) : []

type Change = Pick<StoreEvent, 'status' | 'periodEnd' | 'cancelAtPeriodEnd' | 'revoke'>

function change(type: string, event: Record<string, unknown>): Change | null {
  const expires = time(event.expiration_at_ms)
  if (!expires) return null
  const base = { periodEnd: expires, revoke: false }
  if (ACTIVATE.has(type)) return { ...base, status: 'active', cancelAtPeriodEnd: false }
  if (type === 'EXPIRATION') {
    return { ...base, status: event.expiration_reason === 'SUBSCRIPTION_PAUSED' ? 'paused' : 'expired', cancelAtPeriodEnd: null }
  }
  // Solo programa la pausa: el periodo ya está pagado. PRO termina con el EXPIRATION que llega después.
  if (type === 'SUBSCRIPTION_PAUSED') return { ...base, status: 'active', cancelAtPeriodEnd: true }
  if (type === 'BILLING_ISSUE') {
    return { ...base, status: 'past_due', periodEnd: time(event.grace_period_expiration_at_ms) ?? expires, cancelAtPeriodEnd: null }
  }
  if (event.cancel_reason === 'CUSTOMER_SUPPORT') return { ...base, status: 'canceled', cancelAtPeriodEnd: true, revoke: true }
  // Acompaña a BILLING_ISSUE: el cobro falló, no fue la persona quien canceló.
  if (event.cancel_reason === 'BILLING_ERROR') return { ...base, status: 'past_due', cancelAtPeriodEnd: true }
  return { ...base, status: 'active', cancelAtPeriodEnd: true }
}

export function mapEvent(body: Record<string, unknown>, allowSandbox: boolean): Mapped {
  const event = body.event as Record<string, unknown> | null | undefined
  if (!event || typeof event !== 'object') return { kind: 'invalid', reason: 'event' }
  const type = text(event.type)
  if (!type) return { kind: 'invalid', reason: 'type' }
  if (type !== 'TRANSFER' && !HANDLED.has(type)) return { kind: 'ignored', reason: 'type' }

  const provider = STORES[text(event.store) ?? '']
  if (!provider) return { kind: 'ignored', reason: 'store' }
  // TRANSFER puede venir sin entorno y solo mueve filas que ya existen. En lo demás, si no dice producción es de prueba.
  const production = event.environment === 'PRODUCTION' || (type === 'TRANSFER' && event.environment == null)
  if (!production && !allowSandbox) return { kind: 'ignored', reason: 'sandbox' }

  const eventId = text(event.id)
  const eventAt = time(event.event_timestamp_ms)
  if (!eventId || eventId.length > 200 || !eventAt) return { kind: 'invalid', reason: 'id' }

  if (type === 'TRANSFER') {
    const [from, to] = [uuids(event.transferred_from), uuids(event.transferred_to)]
    if (from.length === 0 || to.length === 0) return { kind: 'ignored', reason: 'transfer' }
    return { kind: 'transfer', event: { provider, eventId, eventAt, from, to } }
  }

  if (!Array.isArray(event.entitlement_ids) || !event.entitlement_ids.includes(ENTITLEMENT)) {
    return { kind: 'ignored', reason: 'entitlement' }
  }
  const userId = text(event.app_user_id)
  if (!userId || !UUID.test(userId)) return { kind: 'invalid', reason: 'app_user_id' }
  const externalId = text(event.original_transaction_id)
  if (!externalId) return { kind: 'invalid', reason: 'original_transaction_id' }
  const result = change(type, event)
  if (!result) return { kind: 'invalid', reason: 'expiration_at_ms' }

  return {
    kind: 'subscription',
    event: {
      provider, eventId, eventAt, externalId, ...result,
      eventType: type,
      userId: userId.toLowerCase(),
      productId: text(event.product_id),
      environment: production ? 'production' : 'sandbox',
    },
  }
}
