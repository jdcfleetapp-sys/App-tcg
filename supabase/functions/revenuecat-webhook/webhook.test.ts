import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { StoreEvent, TransferEvent } from './events'
import { handleWebhook, sameSecret, type Config } from './handler'

const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const AT = Date.parse('2026-12-24T00:00:00Z')
const END = Date.parse('2027-01-24T00:00:00Z')
const SECRET = 'Bearer secreto-de-prueba'

const purchase = (extra: Record<string, unknown> = {}) => ({
  id: 'evt_1', type: 'INITIAL_PURCHASE', store: 'APP_STORE', environment: 'PRODUCTION', event_timestamp_ms: AT, expiration_at_ms: END,
  app_user_id: USER, original_transaction_id: '1000', product_id: 'kardexia_pro_monthly', entitlement_ids: ['kardexia_pro'], ...extra,
})

/** Base simulada con la misma llave de idempotencia que la real. */
function setup(config: Partial<Config> = {}) {
  const applied: StoreEvent[] = []
  const moved: TransferEvent[] = []
  const seen = new Set<string>()
  const first = (event: { provider: string; eventId: string }) => {
    const key = `${event.provider}:${event.eventId}`
    return seen.has(key) ? false : Boolean(seen.add(key))
  }
  const full: Config = {
    secret: SECRET,
    allowSandbox: undefined,
    database: {
      apply: async (event) => (first(event) ? (applied.push(event), 'applied') : 'duplicate'),
      transfer: async (event) => (first(event) ? (moved.push(event), 'applied') : 'duplicate'),
    },
    ...config,
  }
  const send = (event: unknown, auth: string | null = SECRET, method = 'POST') =>
    handleWebhook(
      new Request('https://x.test', {
        method,
        headers: auth == null ? {} : { Authorization: auth },
        ...(method === 'POST' ? { body: JSON.stringify({ api_version: '1.0', event }) } : {}),
      }),
      full,
    )
  return { applied, moved, send }
}

async function mapped(event: Record<string, unknown>, config: Partial<Config> = {}): Promise<StoreEvent> {
  const s = setup(config)
  assert.equal((await s.send(event)).status, 200)
  assert.equal(s.applied.length, 1)
  return s.applied[0]!
}

describe('acceso', () => {
  it('sin secreto o sin base responde 503 y no escribe', async () => {
    for (const secret of [undefined, '', '  ']) {
      const s = setup({ secret })
      assert.equal((await s.send(purchase(), '')).status, 503)
      assert.equal(s.applied.length, 0)
    }
    assert.equal((await setup({ database: null }).send(purchase())).status, 503)
  })
  it('rechaza un token ausente o distinto', async () => {
    const s = setup()
    for (const auth of [null, '', 'Bearer otro', `${SECRET}x`, SECRET.slice(0, -1)]) {
      assert.equal((await s.send(purchase(), auth)).status, 401)
    }
    assert.equal(s.applied.length, 0)
    assert.equal(await sameSecret('a', 'a'), true)
  })
  it('solo acepta POST y JSON', async () => {
    const s = setup()
    assert.equal((await s.send(null, SECRET, 'GET')).status, 405)
    assert.equal((await s.send(null)).status, 400)
  })
})

describe('eventos', () => {
  it('asigna la tienda y activa', async () => {
    for (const [store, provider] of [['APP_STORE', 'apple'], ['MAC_APP_STORE', 'apple'], ['PLAY_STORE', 'google']]) {
      assert.equal((await mapped(purchase({ store }))).provider, provider)
    }
    for (const type of ['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE']) {
      const event = await mapped(purchase({ type }))
      assert.deepEqual(
        [event.status, event.periodEnd, event.cancelAtPeriodEnd, event.revoke, event.environment, event.externalId, event.userId],
        ['active', new Date(END).toISOString(), false, false, 'production', '1000', USER],
      )
    }
    assert.equal((await mapped(purchase({ product_id: 'kardexia_pro_monthly:mensual' }))).productId, 'kardexia_pro_monthly:mensual')
  })
  it('cancelar conserva el periodo; un reembolso revoca', async () => {
    const canceled = await mapped(purchase({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' }))
    assert.deepEqual([canceled.status, canceled.cancelAtPeriodEnd, canceled.revoke], ['active', true, false])
    const refunded = await mapped(purchase({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' }))
    assert.deepEqual([refunded.status, refunded.revoke], ['canceled', true])
  })
  it('vencer desactiva; pausar conserva PRO hasta el fin del periodo', async () => {
    assert.equal((await mapped(purchase({ type: 'EXPIRATION' }))).status, 'expired')
    const paused = await mapped(purchase({ type: 'SUBSCRIPTION_PAUSED', store: 'PLAY_STORE' }))
    assert.deepEqual([paused.status, paused.periodEnd, paused.cancelAtPeriodEnd, paused.revoke], ['active', new Date(END).toISOString(), true, false])
    const ended = purchase({ type: 'EXPIRATION', store: 'PLAY_STORE', expiration_reason: 'SUBSCRIPTION_PAUSED' })
    assert.equal((await mapped(ended)).status, 'paused')
  })
  it('un cobro fallido usa la fecha de gracia si viene', async () => {
    const grace = END + 5 * 86_400_000
    const event = await mapped(purchase({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: grace }))
    assert.deepEqual([event.status, event.periodEnd], ['past_due', new Date(grace).toISOString()])
    assert.equal((await mapped(purchase({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: null }))).periodEnd, new Date(END).toISOString())
    assert.equal((await mapped(purchase({ type: 'CANCELLATION', cancel_reason: 'BILLING_ERROR' }))).status, 'past_due')
  })
  it('un aviso repetido no se aplica dos veces', async () => {
    const s = setup()
    await s.send(purchase())
    assert.deepEqual(await (await s.send(purchase())).json(), { received: true, result: 'duplicate' })
    assert.equal(s.applied.length, 1)
  })
  it('sandbox solo entra con el permiso exacto', async () => {
    for (const allowSandbox of [undefined, 'false', '1', 'TRUE']) {
      const s = setup({ allowSandbox })
      assert.deepEqual(await (await s.send(purchase({ environment: 'SANDBOX' }))).json(), { received: true, result: 'ignored:sandbox' })
      await s.send(purchase({ environment: undefined }))
      assert.equal(s.applied.length, 0)
    }
    assert.equal((await mapped(purchase({ environment: 'SANDBOX' }), { allowSandbox: 'true' })).environment, 'sandbox')
  })
  it('un id que no es de Supabase o datos incompletos dan 400', async () => {
    const s = setup()
    for (const bad of [
      { app_user_id: '$RCAnonymousID:abc' }, { app_user_id: null }, { original_transaction_id: null }, { expiration_at_ms: null }, { id: '' },
    ]) {
      assert.equal((await s.send(purchase(bad))).status, 400)
    }
    assert.equal(s.applied.length, 0)
  })
  it('ignora otras tiendas, otros permisos y eventos ajenos', async () => {
    const s = setup()
    for (const other of [{ store: 'STRIPE' }, { store: 'PROMOTIONAL' }, { entitlement_ids: null }, { entitlement_ids: ['pro'] }, { type: 'TEST' }]) {
      assert.equal((await s.send(purchase(other))).status, 200)
    }
    assert.equal(s.applied.length, 0)
  })
  it('TRANSFER llega sin app_user_id y descarta los ids anónimos', async () => {
    const s = setup()
    const transfer = {
      id: 't1', type: 'TRANSFER', store: 'APP_STORE', event_timestamp_ms: AT,
      transferred_from: ['$RCAnonymousID:x', USER], transferred_to: [OTHER.toUpperCase()],
    }
    assert.equal((await s.send(transfer)).status, 200)
    assert.deepEqual([s.moved[0]!.from, s.moved[0]!.to], [[USER], [OTHER]])
    await s.send({ ...transfer, id: 't2', environment: 'SANDBOX' })
    assert.equal(s.moved.length, 1)
  })
  it('si la base falla pide reintento', async () => {
    const fail = async () => { throw new Error('red') }
    assert.equal((await setup({ database: { apply: fail, transfer: fail } }).send(purchase())).status, 500)
  })
})
