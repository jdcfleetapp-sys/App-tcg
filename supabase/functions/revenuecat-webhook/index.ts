import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { discardingBody } from '../_shared/guard.ts'
import { adminClient } from '../_shared/stripe.ts'
import { ENTITLEMENT } from './events.ts'
import { handleWebhook, type StoreDatabase } from './handler.ts'

function storeDatabase(admin: SupabaseClient): StoreDatabase {
  const call = async (name: string, params: Record<string, unknown>): Promise<string> => {
    const { data, error } = await admin.rpc(name, params)
    if (error) throw new Error(`${name}: ${error.message}`)
    return String(data)
  }
  return {
    apply: (event) =>
      call('apply_store_subscription_event', {
        p_provider: event.provider,
        p_event_id: event.eventId,
        p_event_type: event.eventType,
        p_event_at: event.eventAt,
        p_user: event.userId,
        p_external_id: event.externalId,
        p_product_id: event.productId,
        p_entitlement_id: ENTITLEMENT,
        p_environment: event.environment,
        p_status: event.status,
        p_period_end: event.periodEnd,
        p_cancel: event.cancelAtPeriodEnd,
        p_revoke: event.revoke,
      }),
    transfer: (event) =>
      call('transfer_store_subscription', {
        p_provider: event.provider,
        p_event_id: event.eventId,
        p_event_at: event.eventAt,
        p_from: event.from,
        p_to: event.to,
      }),
  }
}

/** Avisos de RevenueCat. No lleva JWT (`verify_jwt = false`): se compara `Authorization` con un secreto propio. */
Deno.serve(discardingBody((req) => {
  const admin = adminClient()
  return handleWebhook(req, {
    secret: Deno.env.get('REVENUECAT_WEBHOOK_AUTH'),
    allowSandbox: Deno.env.get('REVENUECAT_ALLOW_SANDBOX'),
    database: admin && storeDatabase(admin),
  })
}))
