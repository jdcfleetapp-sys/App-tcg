import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  appCors,
  authUser,
  BodyTooLarge,
  discardingBody,
  httpsUrl,
  isAdmin,
  isServiceCall,
  limitFrom,
  readJsonLimited,
  reserveQuota,
  settingLimit,
} from './guard'

const service = { url: 'https://db.test', key: 'service' }
const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request('https://fn.test', { method: 'POST', body, headers, duplex: 'half' } as RequestInit)

describe('settingLimit', () => {
  const answer = (body: string, status = 200) => async () => new Response(body, { status })

  it('usa el valor guardado', async () => {
    let asked = ''
    const limit = await settingLimit(service, 'scan_global_daily_limit', 1000, async (url) => {
      asked = url
      return new Response('[{"value_int":2500}]')
    })
    assert.equal(limit, 2500)
    assert.equal(asked, 'https://db.test/rest/v1/app_settings?select=value_int&key=eq.scan_global_daily_limit')
  })

  it('vuelve al respaldo si falla, falta o no sirve', async () => {
    const bad = [answer('', 500), answer('[]'), answer('[{"value_int":null}]'), answer('[{"value_int":0}]'), answer('no json')]
    for (const fetcher of bad) assert.equal(await settingLimit(service, 'x', 1000, fetcher), 1000)
    assert.equal(await settingLimit(service, 'x', 1000, async () => Promise.reject(new Error('red'))), 1000)
  })
})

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

describe('isAdmin', () => {
  const req = new Request('https://fn.test', { headers: { Authorization: 'Bearer persona' } })
  const server = (user: Response, admin: Response, calls: [string, string][] = []) => async (url: string, init?: RequestInit) => {
    calls.push([url, new Headers(init?.headers).get('Authorization') ?? ''])
    return url.includes('/auth/') ? user : admin
  }

  it('pregunta a la base con el token de la persona, no con la clave de servicio', async () => {
    const calls: [string, string][] = []
    assert.equal(await isAdmin(req, service, server(Response.json({ id: 'u1' }), Response.json(true), calls)), true)
    assert.deepEqual(calls[1], ['https://db.test/rest/v1/rpc/is_admin', 'Bearer persona'])
  })

  it('rechaza sesión inválida y cuenta normal; si la base falla, avisa en vez de decidir', async () => {
    assert.equal(await isAdmin(req, service, server(new Response('', { status: 403 }), Response.json(true))), false)
    assert.equal(await isAdmin(req, service, server(Response.json({ id: 'u1' }), Response.json(false))), false)
    await assert.rejects(isAdmin(req, service, server(Response.json({ id: 'u1' }), new Response('', { status: 500 }))))
  })
})

describe('isServiceCall', () => {
  const withToken = (token: string) => new Request('https://fn.test', { headers: { Authorization: `Bearer ${token}` } })
  const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.x`

  it('acepta la clave de servicio o un JWT de servicio, y nada más', () => {
    assert.equal(isServiceCall(withToken('service'), 'service'), true)
    assert.equal(isServiceCall(withToken(jwt('service_role')), 'service'), true)
    assert.equal(isServiceCall(withToken(jwt('authenticated')), 'service'), false)
    assert.equal(isServiceCall(new Request('https://fn.test'), ''), false)
  })
})

describe('appCors', () => {
  const allowed = (origin: string) =>
    appCors(new Request('https://fn.test', { headers: { Origin: origin } }))['Access-Control-Allow-Origin']

  it('solo da permiso a la app', () => {
    assert.equal(allowed('https://app-tcg-one.vercel.app'), 'https://app-tcg-one.vercel.app')
    assert.equal(allowed('http://localhost:5173'), 'http://localhost:5173')
    assert.equal(allowed('https://kardexia.app.evil.test'), undefined)
    assert.equal(allowed('http://localhost:5173.evil.test'), undefined)
  })
})

describe('httpsUrl', () => {
  it('solo deja pasar enlaces https con dominio', () => {
    assert.equal(httpsUrl(' https://www.amazon.com.mx/dp/B0 '), 'https://www.amazon.com.mx/dp/B0')
    for (const bad of ['http://a.com', 'javascript:alert(1)', 'https://', 'https://a.com@evil.test/', 'https://localhost', '', null]) {
      assert.equal(httpsUrl(bad), null, String(bad))
    }
  })
})
