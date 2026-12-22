import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type SealedRow = {
  id: string
  set_name: string
  product_name: string
  language: string
  packs_count: number | null
  msrp_mxn: number | string | null
  best_price_mxn: number | string | null
  store_name: string | null
  affiliate_url: string | null
  image_url: string | null
  seller_badge: string | null
  fulfillment_type: string | null
  in_stock: boolean
  release_date: string | null
}

// Solo se avisa de producto nuevo o resurtido; quien llama dice cuál de los dos es.
const EVENTS: Record<string, string> = {
  new: '🆕 Nuevo en stock',
  restock: '🔄 Resurtido',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

function asMoney(value: number | string | null): number | null {
  if (value == null || value === '') return null
  const amount = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(amount) ? amount : null
}

function money(value: number): string {
  return `MX$ ${Math.round(value).toLocaleString('es-MX')}`
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Fecha de salida si es futura en México; null si ya se vende. */
function presaleDate(value: string | null): string | null {
  if (!value) return null
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
  if (value <= today) return null
  return new Date(`${value}T12:00:00Z`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}

function jwtRole(token: string): unknown {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    return (JSON.parse(atob(padded)) as { role?: unknown }).role
  } catch {
    return null
  }
}

// El gateway ya valida la firma del JWT: esta función debe desplegarse con verify_jwt = true.
function authorized(req: Request, serviceKey: string): boolean {
  const header = req.headers.get('Authorization') ?? ''
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  if (!token) return false
  return token === serviceKey || jwtRole(token) === 'service_role'
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !serviceKey || !authorized(req, serviceKey)) {
    return json({ error: 'No autorizado' }, 401)
  }

  const token = Deno.env.get('TELEGRAM_BOT_TOKEN')?.trim()
  const chatId = Deno.env.get('TELEGRAM_CHAT_ID')?.trim()
  if (!token || !chatId) {
    return json({ sent: false, reason: 'not_configured' })
  }

  let body: { id?: unknown; event?: unknown } = {}
  try {
    body = (await req.json()) as { id?: unknown; event?: unknown }
  } catch {
    return json({ error: 'Cuerpo inválido' }, 400)
  }
  const id = typeof body.id === 'string' ? body.id.trim() : ''
  if (!id) return json({ error: 'Falta el producto' }, 400)
  const eventLabel = typeof body.event === 'string' && Object.hasOwn(EVENTS, body.event) ? EVENTS[body.event] : null
  if (!eventLabel) return json({ sent: false, reason: 'event_required' })

  const response = await fetch(
    `${url}/rest/v1/sealed_products?id=eq.${encodeURIComponent(id)}&select=id,set_name,product_name,language,packs_count,msrp_mxn,best_price_mxn,store_name,affiliate_url,image_url,seller_badge,fulfillment_type,in_stock,release_date`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    },
  )
  if (!response.ok) return json({ error: 'No pude leer el producto' }, 502)
  const rows = (await response.json()) as SealedRow[]
  const product = rows[0]
  if (!product) return json({ error: 'Producto no encontrado' }, 404)
  if (product.fulfillment_type !== 'amazon_mx') return json({ sent: false, reason: 'not_amazon_mx' })
  if (!product.in_stock) return json({ sent: false, reason: 'out_of_stock' })

  const price = asMoney(product.best_price_mxn)
  const msrp = asMoney(product.msrp_mxn)
  const packs = product.packs_count != null && product.packs_count > 0 ? product.packs_count : null
  const perPack = price != null && packs != null ? price / packs : null
  const badge = product.seller_badge?.trim() ?? ''
  const heading = badge
    ? `<b>${escapeHtml(badge === 'Full' ? 'FULL' : badge)}</b> · <b>${escapeHtml(product.product_name)}</b>`
    : `<b>${escapeHtml(product.product_name)}</b>`
  const setName = product.set_name.trim()
  const presale = presaleDate(product.release_date)
  const lines = [
    presale ? `🗓️ Preventa · sale el ${presale}` : eventLabel,
    heading,
    setName ? `${escapeHtml(setName)} · ${escapeHtml(product.language)}` : escapeHtml(product.language),
    price != null ? `Precio actual: ${money(price)}` : 'Precio actual: sin dato',
    msrp != null ? `MSRP: ${money(msrp)}` : null,
    perPack != null ? `Costo por sobre: ${money(perPack)} / sobre` : null,
    product.store_name ? `Tienda: ${escapeHtml(product.store_name)}` : null,
  ].filter((line): line is string => Boolean(line))

  const replyMarkup = product.affiliate_url
    ? { inline_keyboard: [[{ text: 'Ver oferta', url: product.affiliate_url }]] }
    : undefined

  const image = product.image_url?.trim() ?? ''
  const usePhoto = /^https:\/\//i.test(image)
  const endpoint = usePhoto
    ? `https://api.telegram.org/bot${token}/sendPhoto`
    : `https://api.telegram.org/bot${token}/sendMessage`
  const payload = usePhoto
    ? {
        chat_id: chatId,
        photo: image,
        caption: lines.join('\n'),
        parse_mode: 'HTML',
        reply_markup: replyMarkup,
      }
    : {
        chat_id: chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML',
        reply_markup: replyMarkup,
      }

  const telegram = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!telegram.ok) {
    const detail = await telegram.text()
    return json({ sent: false, reason: 'telegram_error', detail: detail.slice(0, 240) }, 502)
  }

  if (price != null) {
    await fetch(`${url}/rest/v1/sealed_products?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ last_alerted_price_mxn: price }),
    })
  }

  return json({ sent: true, id })
})
