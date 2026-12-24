import Stripe from 'npm:stripe@23.4.0'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { EventLog, Store, StripeLike } from './billing.ts'

export function stripeClient(): Stripe | null {
  const key = Deno.env.get('STRIPE_SECRET_KEY')?.trim()
  return key ? new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2 }) : null
}

export function asStripeLike(stripe: Stripe): StripeLike {
  return stripe as unknown as StripeLike
}

export function adminClient(): SupabaseClient | null {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null
}

export function subscriptionStore(admin: SupabaseClient): Store {
  const table = () => admin.from('subscriptions')
  const check = (error: { message: string } | null) => {
    if (error) throw new Error(`subscriptions: ${error.message}`)
  }
  return {
    async customerOf(userId) {
      const { data, error } = await table().select('stripe_customer_id').eq('user_id', userId).eq('provider', 'stripe').maybeSingle()
      check(error)
      return data?.stripe_customer_id ?? null
    },
    async saveCustomer(userId, customerId) {
      const row = { user_id: userId, provider: 'stripe', stripe_customer_id: customerId }
      check((await table().upsert(row, { onConflict: 'user_id,provider' })).error)
    },
    async saveSubscription(customerId, row) {
      check(
        (await table().update({ ...row, updated_at: new Date().toISOString() }).eq('stripe_customer_id', customerId)).error,
      )
    },
    async revoke(customerId, subscriptionId, reason) {
      const { data, error } = await table()
        .update({ revoked_subscription_id: subscriptionId, revoked_reason: reason, revoked_at: new Date().toISOString() })
        .eq('stripe_customer_id', customerId)
        .eq('stripe_subscription_id', subscriptionId)
        .select('user_id')
      check(error)
      return (data ?? []).length > 0
    },
    async remove(userId) {
      check((await table().delete().eq('user_id', userId).eq('provider', 'stripe')).error)
    },
  }
}

/** Registro común de avisos ya procesados. */
export function stripeEventLog(admin: SupabaseClient): EventLog {
  const table = () => admin.from('subscription_webhook_events')
  return {
    async seen(eventId) {
      const { data, error } = await table().select('event_id').eq('provider', 'stripe').eq('event_id', eventId).maybeSingle()
      if (error) throw new Error(`webhook_events: ${error.message}`)
      return data != null
    },
    async record(eventId, eventType) {
      const row = { provider: 'stripe', event_id: eventId, event_type: eventType }
      const { error } = await table().upsert(row, { onConflict: 'provider,event_id', ignoreDuplicates: true })
      if (error) throw new Error(`webhook_events: ${error.message}`)
    },
  }
}

/** A dónde vuelve la persona. Sale de la lista de sitios permitidos, nunca de una dirección que mande el cliente. */
export function returnOrigin(cors: Record<string, string>): string {
  return cors['Access-Control-Allow-Origin'] ?? 'https://kardexia.app'
}
