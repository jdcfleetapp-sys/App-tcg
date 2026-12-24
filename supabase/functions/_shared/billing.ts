/** Reglas de cobro de Kardexia PRO, separadas del SDK y de Deno para poder probarlas sin red. */

/** Mientras Stripe reintenta un cobro (`past_due`) la suscripción sigue viva. */
const LIVE = new Set(['active', 'trialing', 'past_due'])
/** Todavía cuentan como suscripción: abrir otra cobraría dos veces. */
const OPEN = new Set([...LIVE, 'unpaid', 'paused'])

export type StripeSubscription = {
  id: string
  status: string
  customer: string | { id: string }
  created: number
  cancel_at: number | null
  cancel_at_period_end: boolean
  livemode: boolean
  items: { data: { current_period_end: number; price: { id: string } }[] }
}

/** Lo que se usa del SDK de Stripe. */
export type StripeLike = {
  customers: {
    create(params: Record<string, unknown>, options: { idempotencyKey: string }): Promise<{ id: string }>
    del(id: string): Promise<unknown>
  }
  subscriptions: {
    list(params: Record<string, unknown>): Promise<{ data: StripeSubscription[] }>
    retrieve(id: string): Promise<StripeSubscription>
    cancel(id: string): Promise<unknown>
  }
  invoicePayments: { list(params: Record<string, unknown>): Promise<{ data: { invoice: unknown }[] }> }
  checkout: {
    sessions: {
      list(params: Record<string, unknown>): Promise<{ data: { id: string }[] }>
      expire(id: string): Promise<unknown>
      create(params: Record<string, unknown>): Promise<{ url: string | null }>
    }
  }
  billingPortal: { sessions: { create(params: Record<string, unknown>): Promise<{ url: string }> } }
}

export type SubscriptionRow = {
  stripe_subscription_id: string | null
  status: string | null
  current_period_end: string | null
  cancel_at_period_end: boolean
  /** Igual a `stripe_subscription_id`: la columna común a todos los proveedores. */
  external_subscription_id: string | null
  store_product_id: string | null
  environment: 'production' | 'sandbox'
}

export type RevokeReason = 'refund' | 'dispute'

/** Solo la fila de Stripe. Las de App Store y Google Play las escribe `revenuecat-webhook`. */
export type Store = {
  customerOf(userId: string): Promise<string | null>
  saveCustomer(userId: string, customerId: string): Promise<void>
  /** Sin efecto si ese cliente ya no es de nadie, por ejemplo tras borrar la cuenta. */
  saveSubscription(customerId: string, row: SubscriptionRow): Promise<void>
  /** Marca esa suscripción como revocada. Falso si no es la de ninguna cuenta. */
  revoke(customerId: string, subscriptionId: string, reason: RevokeReason): Promise<boolean>
  remove(userId: string): Promise<void>
}

/** La que manda: una viva antes que una terminada, y la más nueva entre iguales. */
export function currentSubscription(list: StripeSubscription[]): StripeSubscription | null {
  const rank = (item: StripeSubscription) => (LIVE.has(item.status) ? 2 : OPEN.has(item.status) ? 1 : 0)
  return [...list].sort((a, b) => rank(b) - rank(a) || b.created - a.created)[0] ?? null
}

export function toRow(subscription: StripeSubscription | null): SubscriptionRow {
  if (!subscription) {
    return {
      stripe_subscription_id: null, status: null, current_period_end: null, cancel_at_period_end: false,
      external_subscription_id: null, store_product_id: null, environment: 'production',
    }
  }
  const end = Math.max(0, ...subscription.items.data.map((item) => item.current_period_end))
  return {
    stripe_subscription_id: subscription.id,
    status: subscription.status,
    current_period_end: end > 0 ? new Date(end * 1000).toISOString() : null,
    // El portal puede programar la baja con una fecha en lugar de la bandera.
    cancel_at_period_end: subscription.cancel_at_period_end || subscription.cancel_at != null,
    external_subscription_id: subscription.id,
    store_product_id: subscription.items.data[0]?.price.id ?? null,
    environment: subscription.livemode ? 'production' : 'sandbox',
  }
}

/**
 * Copia el estado actual desde Stripe en lugar de confiar en el evento: así no importa que los
 * avisos lleguen repetidos o en desorden.
 */
export async function syncCustomer(stripe: StripeLike, store: Store, customerId: string): Promise<StripeSubscription | null> {
  const { data } = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 20 })
  const current = currentSubscription(data)
  await store.saveSubscription(customerId, toRow(current))
  return current
}

export async function openPortal(stripe: StripeLike, customerId: string, appUrl: string): Promise<string> {
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    locale: 'es-419',
    return_url: `${appUrl}/perfil`,
  })
  return session.url
}

export async function startCheckout(
  stripe: StripeLike,
  store: Store,
  user: { id: string; email: string | null },
  priceId: string,
  appUrl: string,
): Promise<string> {
  let customerId = await store.customerOf(user.id)
  if (!customerId) {
    // La misma clave en dos clics a la vez devuelve el mismo cliente.
    const customer = await stripe.customers.create(
      { ...(user.email ? { email: user.email } : {}), metadata: { user_id: user.id } },
      { idempotencyKey: `kardexia-customer-${user.id}` },
    )
    customerId = customer.id
    await store.saveCustomer(user.id, customerId)
  }

  const current = await syncCustomer(stripe, store, customerId)
  if (current && OPEN.has(current.status)) return openPortal(stripe, customerId, appUrl)

  // Un pago abierto en otra pestaña podría terminar en una segunda suscripción.
  const open = await stripe.checkout.sessions.list({ customer: customerId, status: 'open', limit: 20 })
  for (const session of open.data) await stripe.checkout.sessions.expire(session.id)

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    client_reference_id: user.id,
    line_items: [{ price: priceId, quantity: 1 }],
    locale: 'es-419',
    success_url: `${appUrl}/perfil?suscripcion=ok`,
    cancel_url: `${appUrl}/perfil?suscripcion=cancelada`,
    integration_identifier: 'kardexia_pro_qhvtzmwe',
  })
  if (!session.url) throw new Error('checkout sin url')
  return session.url
}

/**
 * Al borrar el cliente, Stripe cancela en el acto sus suscripciones y no vuelve a cobrar.
 * Quien solo pagó en una tienda móvil no tiene cliente: no se llama a Stripe y su fila cae con la cuenta.
 */
export async function closeBilling(stripe: StripeLike | null, store: Store, userId: string): Promise<void> {
  const customerId = await store.customerOf(userId)
  if (!customerId) return
  if (!stripe) throw new Error('falta STRIPE_SECRET_KEY')
  try {
    await stripe.customers.del(customerId)
  } catch (error) {
    // Ya no existía: un intento anterior llegó hasta aquí.
    if ((error as { code?: unknown }).code !== 'resource_missing') throw error
  }
  await store.remove(userId)
}

const SYNC_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'invoice.paid',
  'invoice.payment_failed',
])

function idOf(value: unknown): string | null {
  if (typeof value === 'string') return value
  const id = (value as { id?: unknown } | null | undefined)?.id
  return typeof id === 'string' ? id : null
}

/** Pago devuelto por completo o disputado. Un reembolso parcial no quita PRO. */
export function revocationFromEvent(event: {
  type: string
  data: { object: unknown }
}): { paymentIntent: string; reason: RevokeReason } | null {
  const object = event.data.object as { payment_intent?: unknown; amount?: unknown; amount_refunded?: unknown }
  const paymentIntent = idOf(object.payment_intent)
  if (!paymentIntent) return null
  if (event.type === 'charge.dispute.created') return { paymentIntent, reason: 'dispute' }
  if (event.type !== 'charge.refunded') return null
  const [amount, refunded] = [Number(object.amount), Number(object.amount_refunded)]
  return amount > 0 && refunded >= amount ? { paymentIntent, reason: 'refund' } : null
}

/**
 * Quita PRO a la suscripción que cobró ese pago y la cancela en Stripe, para no seguir cobrando algo que ya no se da.
 * Primero la base: aunque la cancelación falle y Stripe repita el aviso, el acceso ya quedó cerrado.
 */
export async function revokePayment(stripe: StripeLike, store: Store, paymentIntent: string, reason: RevokeReason): Promise<void> {
  const { data } = await stripe.invoicePayments.list({
    payment: { type: 'payment_intent', payment_intent: paymentIntent },
    expand: ['data.invoice'],
    limit: 1,
  })
  const invoice = data[0]?.invoice as { parent?: { subscription_details?: { subscription?: unknown } | null } | null } | undefined
  const subscriptionId = idOf(invoice?.parent?.subscription_details?.subscription)
  if (!subscriptionId) return

  const subscription = await stripe.subscriptions.retrieve(subscriptionId)
  const customerId = idOf(subscription.customer)
  if (!customerId) return
  await syncCustomer(stripe, store, customerId)
  if (!(await store.revoke(customerId, subscriptionId, reason))) return
  if (subscription.status === 'canceled' || subscription.status === 'incomplete_expired') return
  await stripe.subscriptions.cancel(subscriptionId)
  await syncCustomer(stripe, store, customerId)
}

/** Con claves de prueba cualquiera podría pagar con una tarjeta de prueba. */
export function isTestKey(key: string | undefined): boolean {
  return /^(sk|rk)_test_/.test(key?.trim() ?? '')
}

/** Cliente que hay que volver a leer, o null si el evento no cambia ninguna suscripción. */
export function customerFromEvent(event: { type: string; data: { object: unknown } }): string | null {
  if (!SYNC_EVENTS.has(event.type)) return null
  return idOf((event.data.object as { customer?: unknown }).customer)
}

export type EventLog = {
  seen(eventId: string): Promise<boolean>
  record(eventId: string, eventType: string): Promise<void>
}

/**
 * Procesa un aviso una sola vez. Se anota al terminar: si algo falla, Stripe lo repite y se vuelve a intentar.
 * Dos copias a la vez pueden procesarse ambas; no hace daño, porque siempre se copia el estado actual de Stripe.
 */
export async function once(log: EventLog, event: { id: string; type: string }, work: () => Promise<void>): Promise<void> {
  if (await log.seen(event.id)) return
  await work()
  await log.record(event.id, event.type)
}
