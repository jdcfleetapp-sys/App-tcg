import { supabase } from '../lib/supabase'

export const PRO_PRICE_MXN = 79
export const PRO_LISTING_LIMIT = 100
export const PRO_DAILY_SCANS = 50
export const FREE_DAILY_SCANS = 10
/** Cartas por foto al escanear una página de carpeta, solo con PRO. El mismo número que `scan-card`. */
export const PRO_PAGE_CARDS = 12
export const PRO_DAILY_GRADED = 100
export const FREE_DAILY_GRADED = 30

const TIMEOUT_MS = 30_000
const GRACE_MS = 3 * 24 * 60 * 60 * 1000

export type Provider = 'stripe' | 'apple' | 'google' | 'manual'

export type Subscription = {
  provider: Provider
  status: string | null
  periodEnd: string | null
  cancelAtPeriodEnd: boolean
  /** PRO retirado a esta suscripción por un reembolso total o una disputa. */
  revokedReason: 'refund' | 'dispute' | null
}

export type Plan = {
  /** Lo que dice `pro_access()` en la base: la misma respuesta que usan los topes del servidor. */
  isPro: boolean
  /** Como mucho una por proveedor. */
  subscriptions: Subscription[]
  /** PRO dado por un administrador. */
  grantUntil: string | null
}

export const NO_PLAN: Plan = { isPro: false, subscriptions: [], grantUntil: null }

export function hasGrant(plan: Plan, now = Date.now()): boolean {
  return plan.grantUntil != null && Date.parse(plan.grantUntil) > now
}

/** Misma regla que `pro_access()`, para una sola suscripción. Aquí solo decide qué se muestra; los topes los aplica la base. */
export function isProSubscription(subscription: Subscription | null, now = Date.now()): boolean {
  if (!subscription?.periodEnd || subscription.revokedReason) return false
  return (
    ['active', 'trialing', 'past_due'].includes(subscription.status ?? '') &&
    Date.parse(subscription.periodEnd) > now - GRACE_MS
  )
}

const PROVIDERS: readonly unknown[] = ['stripe', 'apple', 'google', 'manual']

export async function getMyPlan(userId: string): Promise<Plan> {
  const [access, paid, given] = await Promise.all([
    supabase.rpc('my_pro_access'),
    supabase
      .from('subscriptions')
      .select('provider,status,current_period_end,cancel_at_period_end,external_subscription_id,revoked_subscription_id,revoked_reason')
      .eq('user_id', userId),
    supabase.from('pro_grants').select('expires_at').eq('user_id', userId).maybeSingle(),
  ])
  if (access.error || paid.error || given.error) throw new Error('No pude cargar tu suscripción.')
  const current = (Array.isArray(access.data) ? access.data[0] : null) as { is_pro?: unknown } | null | undefined
  return {
    isPro: current?.is_pro === true,
    subscriptions: (paid.data ?? []).filter((row) => PROVIDERS.includes(row.provider)).map(toSubscription),
    grantUntil: typeof given.data?.expires_at === 'string' ? given.data.expires_at : null,
  }
}

function toSubscription(row: Record<string, unknown>): Subscription {
  const revoked = row.revoked_subscription_id != null && row.revoked_subscription_id === row.external_subscription_id
  return {
    provider: row.provider as Provider,
    status: typeof row.status === 'string' ? row.status : null,
    periodEnd: typeof row.current_period_end === 'string' ? row.current_period_end : null,
    cancelAtPeriodEnd: row.cancel_at_period_end === true,
    revokedReason: revoked ? (row.revoked_reason === 'dispute' ? 'dispute' : 'refund') : null,
  }
}

/** Dirección de Stripe para pagar (`checkout`) o administrar la suscripción (`portal`). */
export async function billingUrl(kind: 'checkout' | 'portal'): Promise<string> {
  const { data, error } = await supabase.functions.invoke(`billing-${kind}`, {
    body: {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (error) throw new Error(await failureText(error))
  const url = (data as { url?: unknown } | null)?.url
  if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('No pude abrir Stripe. Inténtalo otra vez.')
  return url
}

async function failureText(error: unknown): Promise<string> {
  const response = (error as { context?: unknown }).context
  if (response instanceof Response) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    if (typeof body?.error === 'string') return body.error
  }
  return 'No pude abrir Stripe. Revisa tu conexión e inténtalo otra vez.'
}
