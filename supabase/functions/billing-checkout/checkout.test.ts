import assert from 'node:assert/strict'
import { it } from 'node:test'
import { proAccess, STORE_PRO_MESSAGE, type ProProvider } from '../_shared/proAccess'
import { openCheckout } from './checkout'

const run = async (isPro: boolean, provider: ProProvider | null) => {
  let started = 0
  const result = await openCheckout(async () => ({ isPro, provider }), async () => (started++, 'https://pay'))
  return { ...result, started }
}

it('con PRO de App Store o Google Play responde 409 sin tocar Stripe', async () => {
  for (const provider of ['apple', 'google'] as const) {
    assert.deepEqual(await run(true, provider), { status: 409, body: { error: STORE_PRO_MESSAGE }, started: 0 })
    // Ya vencida: puede contratar en la web.
    assert.equal((await run(false, provider)).status, 200)
  }
})

it('Stripe, cortesía y cuenta gratuita siguen igual', async () => {
  for (const [isPro, provider] of [[true, 'stripe'], [true, 'manual'], [false, null]] as const) {
    assert.deepEqual(await run(isPro, provider), { status: 200, body: { url: 'https://pay' }, started: 1 })
  }
})

it('si no se puede comprobar el plan no se abre el pago', async () => {
  const service = { url: 'https://db', key: 'k' }
  const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status })
  assert.deepEqual(await proAccess(service, 'u', reply([{ is_pro: true, provider: 'apple' }])), { isPro: true, provider: 'apple' })
  await assert.rejects(proAccess(service, 'u', reply({}, 500)))
  await assert.rejects(proAccess(service, 'u', reply([])))
  let started = false
  await assert.rejects(openCheckout(() => proAccess(service, 'u', reply({}, 500)), async () => ((started = true), '')))
  assert.equal(started, false)
})
