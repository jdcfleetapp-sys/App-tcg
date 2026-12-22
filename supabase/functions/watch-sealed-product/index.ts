import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { inferSealedMeta } from '../_shared/sealedMeta.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

function clip(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed
}

function asMoney(value: unknown): number | null {
  if (value == null || value === '') return null
  const amount = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(amount) ? amount : null
}

async function handleWatchQuery(
  url: string,
  serviceKey: string,
  action: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  }

  if (action === 'create-query') {
    const query = clip(body.query, 180)
    if (!query) return json({ error: 'Falta la búsqueda' }, 400)
    const source = body.source === 'mercadolibre' || body.source === 'amazon' ? body.source : 'all'
    const language = clip(body.language, 16) || 'ES-LATAM'
    const minPrice = asMoney(body.minPricePerPackMxn) ?? 75
    const maxPrice = asMoney(body.maxPricePerPackMxn) ?? 165
    if (minPrice <= 0 || maxPrice < minPrice) return json({ error: 'El rango por sobre no es válido' }, 400)
    const insert = await fetch(`${url}/rest/v1/sealed_watch_queries`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify({
        query,
        source,
        language,
        min_price_per_pack_mxn: minPrice,
        max_price_per_pack_mxn: maxPrice,
        require_trusted_fulfillment: body.requireTrustedFulfillment === true,
        priority: body.priority === 'normal' ? 'normal' : 'hot',
        is_active: true,
      }),
    })
    if (!insert.ok) {
      const detail = await insert.text()
      return json({ error: 'No pude guardar la búsqueda', detail: detail.slice(0, 240) }, 502)
    }
    const rows = (await insert.json()) as { id?: string }[]
    const id = rows[0]?.id
    if (!id) return json({ error: 'No pude guardar la búsqueda' }, 502)
    return json({ id })
  }

  const id = clip(body.id, 80)
  if (!id) return json({ error: 'Falta la búsqueda' }, 400)

  if (action === 'delete-query') {
    const remove = await fetch(`${url}/rest/v1/sealed_watch_queries?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { ...headers, Prefer: 'return=minimal' },
    })
    if (!remove.ok) return json({ error: 'No pude eliminar la búsqueda' }, 502)
    return json({ id, deleted: true })
  }

  const patch = await fetch(`${url}/rest/v1/sealed_watch_queries?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ is_active: action === 'resume-query' }),
  })
  if (!patch.ok) return json({ error: 'No pude actualizar la búsqueda' }, 502)
  return json({ id, isActive: action === 'resume-query' })
}

function adminEmails(): Set<string> {
  const raw = Deno.env.get('ADMIN_EMAILS') ?? Deno.env.get('SCAN_UNLIMITED_EMAILS') ?? ''
  return new Set(
    raw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.length > 0),
  )
}

function emailFromAuthorization(header: string | null): string | null {
  if (!header?.toLowerCase().startsWith('bearer ')) return null
  const payload = header.slice(7).trim().split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const jsonBody = JSON.parse(atob(padded)) as { role?: unknown; email?: unknown }
    if (jsonBody.role !== 'authenticated' || typeof jsonBody.email !== 'string') return null
    return jsonBody.email.trim().toLowerCase()
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !serviceKey) return json({ error: 'Servidor sin configurar' }, 500)

  const email = emailFromAuthorization(req.headers.get('Authorization'))
  if (!email || !adminEmails().has(email)) return json({ error: 'No autorizado' }, 401)

  let body: Record<string, unknown> = {}
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return json({ error: 'Cuerpo inválido' }, 400)
  }

  const action = clip(body.action, 40)
  if (action === 'create-query' || action === 'pause-query' || action === 'resume-query' || action === 'delete-query') {
    return handleWatchQuery(url, serviceKey, action, body)
  }

  const productName = clip(body.productName, 180)
  const setName = clip(body.setName, 120)
  const language = clip(body.language, 16) || 'ES-LATAM'
  if (!productName || !setName) return json({ error: 'Faltan nombre o expansión' }, 400)

  const inferred = inferSealedMeta(productName, language)
  const productType = clip(body.productType, 40) || inferred.productType || 'Collection'
  const packsRaw = body.packsCount
  const packsCount =
    packsRaw == null || packsRaw === ''
      ? inferred.packsCount
      : Number.isFinite(Number(packsRaw)) && Number(packsRaw) > 0
        ? Math.trunc(Number(packsRaw))
        : null
  const priority = body.priority === 'hot' ? 'hot' : 'normal'

  const insert = await fetch(`${url}/rest/v1/sealed_products`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      product_name: productName,
      set_name: setName,
      product_type: productType,
      language,
      packs_count: packsCount,
      msrp_mxn: asMoney(body.msrpMxn),
      best_price_mxn: asMoney(body.bestPriceMxn),
      store_name: clip(body.storeName, 80) || null,
      affiliate_url: clip(body.affiliateUrl, 500) || null,
      image_url: clip(body.imageUrl, 500) || null,
      country_code: 'MX',
      priority,
      in_stock: true,
    }),
  })
  if (!insert.ok) {
    const detail = await insert.text()
    return json({ error: 'No pude guardar el producto', detail: detail.slice(0, 240) }, 502)
  }
  const rows = (await insert.json()) as { id?: string }[]
  const id = rows[0]?.id
  if (!id) return json({ error: 'No pude guardar el producto' }, 502)

  let notified = false
  if (body.notifyTelegram === true) {
    const notify = await fetch(`${url}/functions/v1/notify-sealed-telegram`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id }),
    })
    if (notify.ok) {
      const result = (await notify.json()) as { sent?: boolean }
      notified = result.sent === true
    }
  }

  return json({ id, notified })
})
