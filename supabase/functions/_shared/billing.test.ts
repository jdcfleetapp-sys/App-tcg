import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  closeBilling,
  currentSubscription,
  customerFromEvent,
  isTestKey,
  once,
  revocationFromEvent,
  revokePayment,
  startCheckout,
  toRow,
  type Store,
  type StripeLike,
  type StripeSubscription,
} from './billing'

const sub = (id: string, status: string, created = 1, extra: Partial<StripeSubscription> = {}): StripeSubscription => ({
  id, status, customer: 'cus_1', created, cancel_at: null, cancel_at_period_end: false, livemode: true,
  items: { data: [{ current_period_end: 1_800_000_000, price: { id: 'price_1' } }] }, ...extra,
})

function setup(options: { customer?: string; subscriptions?: StripeSubscription[]; open?: string[]; invoice?: unknown; owned?: boolean; cancelError?: Error; deleteError?: unknown } = {}) {
  const calls: string[] = []
  let customer = options.customer ?? null
  const stripe: StripeLike = {
    customers: {
      create: async (_params, { idempotencyKey }) => (calls.push(`create ${idempotencyKey}`), { id: 'cus_new' }),
      del: async (id) => {
        calls.push(`del ${id}`)
        if (options.deleteError) throw options.deleteError
      },
    },
    subscriptions: {
      list: async () => ({ data: options.subscriptions ?? [] }),
      retrieve: async (id) => options.subscriptions!.find((item) => item.id === id)!,
      cancel: async (id) => {
        calls.push(`cancel ${id}`)
        if (options.cancelError) throw options.cancelError
      },
    },
    invoicePayments: { list: async () => ({ data: options.invoice ? [{ invoice: options.invoice }] : [] }) },
    checkout: {
      sessions: {
        list: async () => ({ data: (options.open ?? []).map((id) => ({ id })) }),
        expire: async (id) => calls.push(`expire ${id}`),
        create: async (params) => (calls.push(`checkout ${params.customer} ${params.success_url}`), { url: 'https://pay' }),
      },
    },
    billingPortal: { sessions: { create: async (params) => (calls.push(`portal ${params.customer}`), { url: 'https://portal' }) } },
  }
  const store: Store = {
    customerOf: async () => customer,
    saveCustomer: async (_user, id) => void (calls.push(`save ${id}`), (customer = id)),
    saveSubscription: async (id, row) => void calls.push(`sync ${id} ${row.status}`),
    revoke: async (_customer, id, reason) => (calls.push(`revoke ${id} ${reason}`), options.owned ?? true),
    remove: async () => void calls.push('remove'),
  }
  return { calls, stripe, store }
}

const user = { id: 'u1', email: 'a@b.test' }
const pay = (s: ReturnType<typeof setup>) => startCheckout(s.stripe, s.store, user, 'price_1', 'https://app.test')

describe('currentSubscription', () => {
  it('prefiere una viva aunque haya otra más nueva terminada', () => {
    assert.equal(currentSubscription([sub('a', 'active', 1), sub('b', 'canceled', 9)])?.id, 'a')
    assert.equal(currentSubscription([sub('a', 'canceled', 1), sub('b', 'canceled', 9)])?.id, 'b')
    assert.equal(currentSubscription([]), null)
  })
})

describe('toRow', () => {
  it('marca la baja programada por bandera o por fecha', () => {
    assert.equal(toRow(sub('a', 'active')).cancel_at_period_end, false)
    assert.equal(toRow(sub('a', 'active', 1, { cancel_at: 5 })).cancel_at_period_end, true)
    assert.equal(toRow(sub('a', 'active')).current_period_end, '2027-01-15T08:00:00.000Z')
    assert.equal(toRow(null).status, null)
  })
  it('llena también las columnas comunes a todos los proveedores', () => {
    const row = toRow(sub('a', 'active'))
    assert.deepEqual([row.external_subscription_id, row.store_product_id, row.environment], ['a', 'price_1', 'production'])
    assert.equal(toRow(sub('a', 'active', 1, { livemode: false })).environment, 'sandbox')
  })
})

describe('startCheckout', () => {
  it('crea y guarda el cliente antes de abrir el pago', async () => {
    const s = setup()
    assert.equal(await pay(s), 'https://pay')
    assert.deepEqual(s.calls, [
      'create kardexia-customer-u1', 'save cus_new', 'sync cus_new null', 'checkout cus_new https://app.test/perfil?suscripcion=ok',
    ])
  })
  it('con una suscripción abierta va al portal y no cobra otra', async () => {
    for (const status of ['active', 'trialing', 'past_due', 'unpaid', 'paused']) {
      const s = setup({ customer: 'cus_1', subscriptions: [sub('a', status)] })
      assert.equal(await pay(s), 'https://portal')
      assert.ok(!s.calls.some((call) => call.startsWith('checkout')))
    }
  })
  it('tras cancelar se puede volver a pagar, y cierra los pagos abiertos', async () => {
    const s = setup({ customer: 'cus_1', subscriptions: [sub('a', 'canceled')], open: ['cs_old'] })
    assert.equal(await pay(s), 'https://pay')
    assert.ok(s.calls.indexOf('expire cs_old') < s.calls.findIndex((call) => call.startsWith('checkout')))
  })
})

describe('closeBilling', () => {
  it('sin cliente no necesita Stripe', async () => {
    const s = setup()
    await closeBilling(null, s.store, 'u1')
    assert.deepEqual(s.calls, [])
  })
  it('si Stripe falla se detiene; si el cliente ya no existe, sigue', async () => {
    const down = setup({ customer: 'cus_1', deleteError: new Error('red') })
    await assert.rejects(closeBilling(down.stripe, down.store, 'u1'))
    assert.ok(!down.calls.includes('remove'))
    await assert.rejects(closeBilling(null, down.store, 'u1'))
    const gone = setup({ customer: 'cus_1', deleteError: Object.assign(new Error('x'), { code: 'resource_missing' }) })
    await closeBilling(gone.stripe, gone.store, 'u1')
    assert.ok(gone.calls.includes('remove'))
  })
})

describe('revocationFromEvent', () => {
  const event = (type: string, object: unknown) => revocationFromEvent({ type, data: { object } })
  it('solo un reembolso total o una disputa', () => {
    assert.deepEqual(event('charge.refunded', { payment_intent: 'pi', amount: 7900, amount_refunded: 7900 }), { paymentIntent: 'pi', reason: 'refund' })
    assert.equal(event('charge.refunded', { payment_intent: 'pi', amount: 7900, amount_refunded: 7899 }), null)
    assert.deepEqual(event('charge.dispute.created', { payment_intent: { id: 'pi' }, amount: 7900 }), { paymentIntent: 'pi', reason: 'dispute' })
    assert.equal(event('invoice.paid', { payment_intent: 'pi' }), null)
  })
})

describe('revokePayment', () => {
  const invoice = { parent: { subscription_details: { subscription: 'a' } } }
  it('quita PRO antes de cancelar, aunque la cancelación falle', async () => {
    const s = setup({ subscriptions: [sub('a', 'active')], invoice, cancelError: new Error('red') })
    await assert.rejects(revokePayment(s.stripe, s.store, 'pi', 'refund'))
    assert.deepEqual(s.calls, ['sync cus_1 active', 'revoke a refund', 'cancel a'])
  })
  it('no cancela dos veces, ni toca pagos o cuentas ajenas', async () => {
    const done = setup({ subscriptions: [sub('a', 'canceled')], invoice })
    await revokePayment(done.stripe, done.store, 'pi', 'dispute')
    assert.ok(!done.calls.includes('cancel a'))
    const foreign = setup({ subscriptions: [sub('a', 'active')], invoice, owned: false })
    await revokePayment(foreign.stripe, foreign.store, 'pi', 'refund')
    assert.ok(!foreign.calls.includes('cancel a'))
    const loose = setup()
    await revokePayment(loose.stripe, loose.store, 'pi', 'refund')
    assert.deepEqual(loose.calls, [])
  })
})

it('reconoce las claves de prueba', () => {
  assert.equal(isTestKey(' sk_test_x'), true)
  assert.equal(isTestKey('rk_test_x'), true)
  assert.equal(isTestKey('sk_live_x'), false)
  assert.equal(isTestKey(undefined), false)
})

it('un aviso ya anotado no se repite, y uno que falló sí', async () => {
  const seen = new Set<string>()
  const log = { seen: async (id: string) => seen.has(id), record: async (id: string) => void seen.add(id) }
  const event = { id: 'evt_1', type: 'invoice.paid' }
  let runs = 0
  await assert.rejects(once(log, event, async () => { throw new Error('red') }))
  await once(log, event, async () => void runs++)
  await once(log, event, async () => void runs++)
  assert.equal(runs, 1)
})

describe('customerFromEvent', () => {
  it('lee el cliente solo de los eventos que cambian la suscripción', () => {
    const event = (type: string, customer: unknown) => customerFromEvent({ type, data: { object: { customer } } })
    assert.equal(event('invoice.paid', 'cus_1'), 'cus_1')
    assert.equal(event('customer.subscription.deleted', { id: 'cus_2' }), 'cus_2')
    assert.equal(event('charge.succeeded', 'cus_1'), null)
    assert.equal(event('checkout.session.completed', null), null)
  })
})
