import { supabase } from '../lib/supabase'

export const PRO_NOTE_MAX = 200

export type ProAccount = {
  userId: string
  email: string
  username: string | null
  isPro: boolean
  stripeStatus: string | null
  stripeUntil: string | null
  stripeCanceling: boolean
  revokedReason: string | null
  grantUntil: string | null
  grantNote: string | null
  store: { provider: 'apple' | 'google'; status: string | null; until: string | null; canceling: boolean; refunded: boolean } | null
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null
}

/** Los avisos escritos en la base (`P0001`) ya están pensados para mostrarse. */
function failure(error: { message: string; code?: string }, fallback: string): Error {
  return new Error(error.code === 'P0001' ? error.message : fallback)
}

/** Busca por correo completo. `null` si no hay cuenta. */
export async function findProAccount(email: string): Promise<ProAccount | null> {
  const { data, error } = await supabase.rpc('admin_find_pro_user', { p_email: email.trim() })
  if (error) throw failure(error, 'No pude buscar la cuenta.')
  const row = (Array.isArray(data) ? data[0] : null) as Record<string, unknown> | null | undefined
  if (!row) return null
  return {
    userId: String(row.user_id),
    email: text(row.email) ?? '',
    username: text(row.username),
    isPro: row.is_pro === true,
    stripeStatus: text(row.stripe_status),
    stripeUntil: text(row.stripe_until),
    stripeCanceling: row.stripe_canceling === true,
    revokedReason: text(row.revoked_reason),
    grantUntil: text(row.grant_until),
    grantNote: text(row.grant_note),
    store:
      row.store_provider === 'apple' || row.store_provider === 'google'
        ? {
            provider: row.store_provider,
            status: text(row.store_status),
            until: text(row.store_until),
            canceling: row.store_canceling === true,
            refunded: row.store_refunded === true,
          }
        : null,
  }
}

/** Da PRO hasta el final de `until` (`AAAA-MM-DD`), o lo quita con `null`. No toca Stripe. */
export async function setProGrant(userId: string, until: string | null, note = ''): Promise<void> {
  const { error } = await supabase.rpc('admin_set_user_pro', { p_user: userId, p_until: until, p_note: note.trim() || null })
  if (error) throw failure(error, 'No pude guardar el cambio.')
}
