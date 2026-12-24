import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { openPortal } from '../_shared/billing.ts'
import { appCors, authUser, discardingBody, type AuthUser } from '../_shared/guard.ts'
import { adminClient, asStripeLike, returnOrigin, stripeClient, subscriptionStore } from '../_shared/stripe.ts'

/** Abre el portal de Stripe: tarjeta, recibos y cancelación. */
Deno.serve(discardingBody(async (req) => {
  const cors = appCors(req)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const admin = adminClient()
  const stripe = stripeClient()
  if (!url || !key || !admin || !stripe) return json({ error: 'Los pagos todavía no están disponibles.' }, 503)

  let user: AuthUser | null
  try {
    user = await authUser(req, { url, key })
  } catch {
    return json({ error: 'No pude comprobar tu sesión. Intenta más tarde.' }, 503)
  }
  if (!user) return json({ error: 'Inicia sesión para administrar tu suscripción.' }, 401)

  try {
    const customerId = await subscriptionStore(admin).customerOf(user.id)
    if (!customerId) return json({ error: 'Todavía no tienes una suscripción.' }, 404)
    return json({ url: await openPortal(asStripeLike(stripe), customerId, returnOrigin(cors)) })
  } catch (error) {
    console.error('billing-portal', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'No pude abrir tu suscripción. Inténtalo otra vez.' }, 502)
  }
}))
