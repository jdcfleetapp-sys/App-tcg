import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { BodyTooLarge, discardingBody, httpsUrl, isAdmin, readJsonLimited } from '../_shared/guard.ts'
import { inferSealedMeta } from '../_shared/sealedMeta.ts'

const MAX_BODY_BYTES = 16 * 1024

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
      await logFailure('create-query', insert)
      return json({ error: 'No pude guardar la búsqueda' }, 502)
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

const FULFILLMENT = new Set(['full', 'official_store', 'amazon_mx', 'third_party'])

/** Lo que diga el formulario; si no lo dice, un enlace de Amazon México cuenta como Amazon. */
function fulfillmentOf(value: unknown, affiliateUrl: string | null): string | null {
  if (typeof value === 'string' && FULFILLMENT.has(value)) return value
  if (!affiliateUrl) return null
  return /(^|\.)amazon\.com\.mx$/.test(new URL(affiliateUrl).hostname) ? 'amazon_mx' : null
}

async function logFailure(step: string, response: Response): Promise<void> {
  console.error(step, response.status, (await response.text().catch(() => '')).slice(0, 240))
}

Deno.serve(discardingBody(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !serviceKey) return json({ error: 'Servidor sin configurar' }, 500)

  try {
    if (!(await isAdmin(req, { url, key: serviceKey }))) return json({ error: 'No autorizado' }, 401)
  } catch (error) {
    console.error('admin', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'No pude comprobar tu cuenta. Intenta otra vez.' }, 503)
  }

  let body: Record<string, unknown> = {}
  try {
    body = await readJsonLimited(req, MAX_BODY_BYTES)
  } catch (error) {
    if (error instanceof BodyTooLarge) return json({ error: 'Cuerpo demasiado grande' }, 413)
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

  const affiliateUrl = httpsUrl(body.affiliateUrl)
  if (!affiliateUrl && clip(body.affiliateUrl, 500)) return json({ error: 'El enlace debe empezar con https://' }, 400)
  const imageUrl = httpsUrl(body.imageUrl)
  if (!imageUrl && clip(body.imageUrl, 500)) return json({ error: 'La imagen debe empezar con https://' }, 400)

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
      affiliate_url: affiliateUrl,
      image_url: imageUrl,
      fulfillment_type: fulfillmentOf(body.fulfillmentType, affiliateUrl),
      country_code: 'MX',
      priority,
      in_stock: true,
    }),
  })
  if (!insert.ok) {
    await logFailure('create-product', insert)
    return json({ error: 'No pude guardar el producto' }, 502)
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
      body: JSON.stringify({ id, event: 'new' }),
    })
    if (!notify.ok) {
      await logFailure('notify', notify)
    } else {
      const result = (await notify.json()) as { sent?: boolean }
      notified = result.sent === true
    }
  }

  return json({ id, notified })
}))
