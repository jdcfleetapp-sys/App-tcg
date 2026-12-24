import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { closeBilling } from '../_shared/billing.ts'
import { asStripeLike, stripeClient, subscriptionStore } from '../_shared/stripe.ts'
import { deleteAccount, type AdminClient } from './account.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

/** Borra la cuenta de quien llama. El id sale solo del token: nada del cuerpo elige a quién borrar. */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) return json({ error: 'El servicio no está disponible.' }, 503)

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'Inicia sesión para eliminar tu cuenta.' }, 401)

  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  // Auth comprueba firma, vigencia y que la sesión siga abierta.
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return json({ error: 'Tu sesión venció. Vuelve a entrar e inténtalo otra vez.' }, 401)
  if (body?.confirm !== 'ELIMINAR') return json({ error: 'Falta confirmar el borrado.' }, 400)

  try {
    // Primero el cobro: si Stripe no responde no se borra nada, para no seguir cobrando a una cuenta que ya no existe.
    const stripe = stripeClient()
    await closeBilling(stripe && asStripeLike(stripe), subscriptionStore(admin), data.user.id)
    await deleteAccount(admin as unknown as AdminClient, data.user.id)
    return json({ deleted: true })
  } catch (reason) {
    console.error('delete-account', reason instanceof Error ? reason.message : reason)
    return json({ error: 'No pude eliminar la cuenta. Inténtalo otra vez.' }, 500)
  }
})
