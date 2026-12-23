import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { authUser, BodyTooLarge, discardingBody, limitFrom, readJsonLimited, reserveQuota } from './guard'

const service = { url: 'https://db.test', key: 'service' }
const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request('https://fn.test', { method: 'POST', body, headers, duplex: 'half' } as RequestInit)

describe('readJsonLimited', () => {
  it('lee un cuerpo normal y rechaza lo que no es un objeto', async () => {
    assert.deepEqual(await readJsonLimited(post('{"a":"ñ"}'), 100), { a: 'ñ' })
    await assert.rejects(readJsonLimited(post('[1]'), 100), SyntaxError)
    await assert.rejects(readJsonLimited(post('{'), 100), SyntaxError)
  })

  it('corta por Content-Length y también cuando no viene', async () => {
    await assert.rejects(readJsonLimited(post('{}', { 'content-length': '101' }), 100), BodyTooLarge)
    let sent = 0
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1
        controller.enqueue(new Uint8Array(40))
      },
    })
    await assert.rejects(readJsonLimited(post(endless), 100), BodyTooLarge)
    assert.ok(sent < 10, `leyó ${sent} trozos`)
  })
})

describe('discardingBody', () => {
  const upload = (chunks: number) => {
    const state = { sent: 0, closed: false }
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (state.sent === chunks) {
          state.closed = true
          controller.close()
          return
        }
        state.sent += 1
        controller.enqueue(new Uint8Array(1024 * 1024))
      },
    })
    return { state, req: post(body) }
  }

  it('termina de leer el cuerpo aunque se rechace antes o a la mitad', async () => {
    const early = upload(4)
    assert.equal((await discardingBody(async () => new Response('', { status: 401 }))(early.req)).status, 401)
    assert.ok(early.state.closed)

    const half = upload(4)
    const reject = discardingBody(async (req) => {
      await assert.rejects(readJsonLimited(req, 100), BodyTooLarge)
      return new Response('', { status: 413 })
    })
    assert.equal((await reject(half.req)).status, 413)
    assert.ok(half.state.closed)
  })

  it('no lee sin fin', async () => {
    const huge = upload(1000)
    await discardingBody(async () => new Response())(huge.req)
    assert.ok(huge.state.sent < 20, `leyó ${huge.state.sent} MB`)
  })
})

describe('authUser', () => {
  const call = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status })
  const signed = new Request('https://fn.test', { headers: { Authorization: 'Bearer t' } })

  it('sin token o con la clave pública no hay usuario', async () => {
    assert.equal(await authUser(new Request('https://fn.test'), service, call(200, { id: 'x' })), null)
    assert.equal(await authUser(signed, service, call(403, {})), null)
  })

  it('solo da el correo si está confirmado', async () => {
    assert.deepEqual(await authUser(signed, service, call(200, { id: 'u', email: 'A@b.c' })), { id: 'u', email: null })
    assert.deepEqual(await authUser(signed, service, call(200, { id: 'u', email: 'A@b.c', email_confirmed_at: 'x' })), { id: 'u', email: 'a@b.c' })
  })

  it('una caída de Auth no se confunde con falta de sesión', async () => {
    await assert.rejects(authUser(signed, service, call(500, {})))
  })
})

describe('topes', () => {
  it('distingue agotado de no disponible', async () => {
    const reply = (status: number, body: string) => async () => new Response(body, { status })
    assert.equal(await reserveQuota(service, 's', 5, 1, reply(200, '3')), 3)
    assert.equal(await reserveQuota(service, 's', 5, 1, reply(200, 'null')), 'limited')
    assert.equal(await reserveQuota(service, 's', 5, 1, reply(500, '')), 'unavailable')
  })

  it('ignora una variable mal escrita', () => {
    assert.equal(limitFrom('200', 5), 200)
    for (const raw of [undefined, '', ' ', 'x', '0', '-3', '1.5']) assert.equal(limitFrom(raw, 5), 5)
  })
})
