import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { isTestKey, startCheckout } from '../_shared/billing.ts'
import { appCors, authUser, discardingBody, isAdmin, type AuthUser } from '../_shared/guard.ts'
import { proAccess } from '../_shared/proAccess.ts'
import { adminClient, asStripeLike, returnOrigin, stripeClient, subscriptionStore } from '../_shared/stripe.ts'
import { openCheckout } from './checkout.ts'

/** Abre el pago de Kardexia PRO. El precio sale del servidor; el cuerpo de la petición no se usa. */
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
  const priceId = Deno.env.get('STRIPE_PRICE_ID_MONTHLY')?.trim()
  if (!url || !key || !admin || !stripe || !priceId) return json({ error: 'Los pagos todavía no están disponibles.' }, 503)

  let user: AuthUser | null
  let allowed: boolean
  try {
    user = await authUser(req, { url, key })
    // En modo de prueba solo pagan los administradores, aunque alguien llame a esta función sin pasar por la app.
    allowed = user != null && (!isTestKey(Deno.env.get('STRIPE_SECRET_KEY')) || (await isAdmin(req, { url, key })))
  } catch {
    return json({ error: 'No pude comprobar tu sesión. Intenta más tarde.' }, 503)
  }
  if (!user) return json({ error: 'Inicia sesión para administrar tu suscripción.' }, 401)
  const buyer = user

  if (!allowed) return json({ error: 'Kardexia PRO todavía no está disponible.' }, 403)

  try {
    const { status, body } = await openCheckout(
      () => proAccess({ url, key }, buyer.id),
      () => startCheckout(asStripeLike(stripe), subscriptionStore(admin), buyer, priceId, returnOrigin(cors)),
    )
    return json(body, status)
  } catch (error) {
    console.error('billing-checkout', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'No pude abrir el pago. Inténtalo otra vez.' }, 502)
  }
}))
