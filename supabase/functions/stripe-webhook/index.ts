import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import Stripe from 'npm:stripe@23.4.0'
import { customerFromEvent, once, revocationFromEvent, revokePayment, syncCustomer } from '../_shared/billing.ts'
import { adminClient, asStripeLike, stripeClient, stripeEventLog, subscriptionStore } from '../_shared/stripe.ts'

const crypto = Stripe.createSubtleCryptoProvider()

/** Avisos de Stripe. No lleva JWT (`verify_jwt = false`): lo que se comprueba es la firma del cuerpo. */
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 })
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET')?.trim()
  const stripe = stripeClient()
  const admin = adminClient()
  if (!secret || !stripe || !admin) return new Response('not configured', { status: 503 })

  const signature = req.headers.get('stripe-signature')
  if (!signature) return new Response('signature', { status: 400 })
  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), signature, secret, undefined, crypto)
  } catch {
    return new Response('signature', { status: 400 })
  }

  try {
    const store = subscriptionStore(admin)
    const revocation = revocationFromEvent(event)
    const customerId = customerFromEvent(event)
    if (revocation || customerId) {
      await once(stripeEventLog(admin), event, async () => {
        if (revocation) await revokePayment(asStripeLike(stripe), store, revocation.paymentIntent, revocation.reason)
        if (customerId) await syncCustomer(asStripeLike(stripe), store, customerId)
      })
    }
    return Response.json({ received: true })
  } catch (error) {
    // Con un 500 Stripe vuelve a mandar el aviso.
    console.error('stripe-webhook', event.type, error instanceof Error ? error.message : 'unknown')
    return new Response('retry', { status: 500 })
  }
})
