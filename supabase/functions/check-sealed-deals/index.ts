import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { inferSealedMeta } from '../_shared/sealedMeta.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const TCGCSV_HEADERS = {
  accept: 'application/json',
  'user-agent': 'app-tcg/0.1',
}

const TITLE_BLACKLIST = [
  'vacia',
  'sin sobres',
  'solo caja',
  'proxy',
  'replica',
  'doradas',
  'custom',
  'lote',
  'usado',
  'abierta',
  'codigo',
  'acrilico',
  'protector',
  'funda',
]

type SealedRow = {
  id: string
  product_name: string
  language: string
  best_price_mxn: number | string | null
  last_alerted_price_mxn: number | string | null
  in_stock: boolean
  tcgcsv_group_id: number | null
}

type WatchQuery = {
  id: string
  query: string
  source: string
  language: string
  min_price_per_pack_mxn: number | string
  max_price_per_pack_mxn: number | string
  require_trusted_fulfillment: boolean
  priority: string
}

type MlItem = {
  id?: string
  title?: string
  price?: number
  permalink?: string
  thumbnail?: string
  official_store_id?: number | null
  shipping?: { logistic_type?: string | null }
  seller?: {
    seller_reputation?: {
      level_id?: string | null
      power_seller_status?: string | null
    }
  }
}

type TcgcsvProduct = { productId?: number; name?: string }
type TcgcsvPrice = { productId?: number; marketPrice?: number | null; midPrice?: number | null }

type ExistingSealed = {
  id: string
  last_alerted_price_mxn: number | string | null
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

function asMoney(value: number | string | null | undefined): number | null {
  if (value == null || value === '') return null
  const amount = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(amount) ? amount : null
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function foldTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

function bearerToken(req: Request): string {
  const header = req.headers.get('Authorization') ?? ''
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
}

function jwtPayload(token: string): { role?: unknown; email?: unknown } | null {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    return JSON.parse(atob(padded)) as { role?: unknown; email?: unknown }
  } catch {
    return null
  }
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

function authorized(req: Request, serviceKey: string): boolean {
  const token = bearerToken(req)
  if (!token) return false
  if (token === serviceKey) return true
  const payload = jwtPayload(token)
  if (!payload) return false
  if (payload.role === 'service_role') return true
  if (payload.role !== 'authenticated' || typeof payload.email !== 'string') return false
  return adminEmails().has(payload.email.trim().toLowerCase())
}

function restHeaders(serviceKey: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    ...extra,
  }
}

async function usdToMxn(): Promise<number> {
  try {
    const response = await fetch('https://open.er-api.com/v6/latest/USD')
    if (!response.ok) return 20
    const body = (await response.json()) as { rates?: { MXN?: number } }
    const rate = body.rates?.MXN
    return typeof rate === 'number' && rate > 0 ? rate : 20
  } catch {
    return 20
  }
}

async function catalog(categoryId: number, groupId: number): Promise<{ products: TcgcsvProduct[]; prices: TcgcsvPrice[] }> {
  const [productsRes, pricesRes] = await Promise.all([
    fetch(`https://tcgcsv.com/tcgplayer/${categoryId}/${groupId}/products`, { headers: TCGCSV_HEADERS }),
    fetch(`https://tcgcsv.com/tcgplayer/${categoryId}/${groupId}/prices`, { headers: TCGCSV_HEADERS }),
  ])
  const productsBody = productsRes.ok ? ((await productsRes.json()) as { results?: TcgcsvProduct[] }) : { results: [] }
  const pricesBody = pricesRes.ok ? ((await pricesRes.json()) as { results?: TcgcsvPrice[] }) : { results: [] }
  return { products: productsBody.results ?? [], prices: pricesBody.results ?? [] }
}

function matchPrice(productName: string, products: TcgcsvProduct[], prices: TcgcsvPrice[]): number | null {
  const needle = fold(productName)
  if (!needle) return null
  const match =
    products.find((item) => fold(item.name ?? '') === needle) ??
    products.find((item) => {
      const name = fold(item.name ?? '')
      return name.includes(needle) || needle.includes(name)
    })
  if (!match?.productId) return null
  const quote = prices.find((item) => item.productId === match.productId)
  const usd = quote?.marketPrice ?? quote?.midPrice ?? null
  return typeof usd === 'number' && usd > 0 ? usd : null
}

function blockedTitle(title: string): boolean {
  const folded = foldTitle(title)
  return TITLE_BLACKLIST.some((term) => folded.includes(term))
}

function hiResImage(thumbnail: string | undefined): string | null {
  const raw = thumbnail?.trim() ?? ''
  if (!raw) return null
  return raw.replace(/^http:\/\//i, 'https://').replace(/-I\.(jpe?g|webp|png)/i, '-O.$1')
}

function fulfillmentOf(item: MlItem): {
  isOfficial: boolean
  isFull: boolean
  isGreenSeller: boolean
  fulfillmentType: 'official_store' | 'full' | 'third_party'
  sellerBadge: string | null
} {
  const isOfficial = item.official_store_id != null
  const isFull = item.shipping?.logistic_type === 'fulfillment'
  const level = item.seller?.seller_reputation?.level_id ?? ''
  const power = item.seller?.seller_reputation?.power_seller_status ?? ''
  const isGreenSeller =
    ['5_green', '4_light_green'].includes(level) || ['platinum', 'gold', 'silver'].includes(power)
  const fulfillmentType = isOfficial ? 'official_store' : isFull ? 'full' : 'third_party'
  const sellerBadge = isOfficial ? 'Tienda Oficial' : isFull ? 'Full' : isGreenSeller ? 'MercadoLíder' : null
  return { isOfficial, isFull, isGreenSeller, fulfillmentType, sellerBadge }
}

async function notifyDeal(url: string, serviceKey: string, id: string): Promise<boolean> {
  const notify = await fetch(`${url}/functions/v1/notify-sealed-telegram`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ id }),
  })
  if (!notify.ok) return false
  const result = (await notify.json()) as { sent?: boolean }
  return result.sent === true
}

async function searchMercadoLibre(query: string): Promise<{ items: MlItem[]; error: string | null }> {
  const token = Deno.env.get('MELI_ACCESS_TOKEN')?.trim()
  const headers: Record<string, string> = {
    accept: 'application/json',
    'user-agent': 'app-tcg/0.1',
  }
  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetch(
    `https://api.mercadolibre.com/sites/MLM/search?q=${encodeURIComponent(query)}&condition=new&limit=30`,
    { headers },
  )
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 180)
    return {
      items: [],
      error: `Mercado Libre respondió ${response.status}${detail ? `: ${detail}` : ''}`,
    }
  }
  const body = (await response.json()) as { results?: MlItem[] }
  return { items: body.results ?? [], error: null }
}

async function upsertMlProduct(
  url: string,
  serviceKey: string,
  watch: WatchQuery,
  item: MlItem,
  packsCount: number,
  fulfillmentType: string,
  sellerBadge: string | null,
): Promise<{ id: string; isNew: boolean; lastAlerted: number | null } | null> {
  const externalId = item.id?.trim() ?? ''
  const title = item.title?.trim() ?? ''
  const price = typeof item.price === 'number' && item.price > 0 ? item.price : null
  if (!externalId || !title || price == null) return null

  const existingRes = await fetch(
    `${url}/rest/v1/sealed_products?external_id=eq.${encodeURIComponent(externalId)}&select=id,last_alerted_price_mxn`,
    { headers: restHeaders(serviceKey) },
  )
  const existingRows = existingRes.ok ? ((await existingRes.json()) as ExistingSealed[]) : []
  const existing = existingRows[0] ?? null

  const inferred = inferSealedMeta(title, watch.language)
  const payload = {
    external_id: externalId,
    product_name: title.slice(0, 180),
    set_name: watch.query.trim().slice(0, 120),
    product_type: inferred.productType || 'Collection',
    language: watch.language,
    packs_count: packsCount,
    best_price_mxn: price,
    store_name: 'Mercado Libre MX',
    affiliate_url: item.permalink?.trim() || null,
    image_url: hiResImage(item.thumbnail),
    seller_badge: sellerBadge,
    fulfillment_type: fulfillmentType,
    country_code: 'MX',
    priority: watch.priority === 'hot' ? 'hot' : 'normal',
    in_stock: true,
    updated_at: new Date().toISOString(),
  }

  const upsert = await fetch(`${url}/rest/v1/sealed_products?on_conflict=external_id`, {
    method: 'POST',
    headers: restHeaders(serviceKey, {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation',
    }),
    body: JSON.stringify(payload),
  })
  if (!upsert.ok) return null
  const rows = (await upsert.json()) as { id?: string }[]
  const id = rows[0]?.id ?? existing?.id
  if (!id) return null
  return {
    id,
    isNew: existing == null,
    lastAlerted: asMoney(existing?.last_alerted_price_mxn ?? null),
  }
}

async function scanWatchQueries(
  url: string,
  serviceKey: string,
  priority: 'hot' | 'normal' | 'all',
): Promise<{ scanned: number; upserted: number; alerted: number; skipped: number; errors: string[] }> {
  const priorityFilter = priority === 'all' ? '' : `&priority=eq.${priority}`
  const list = await fetch(
    `${url}/rest/v1/sealed_watch_queries?is_active=eq.true&source=in.(all,mercadolibre)${priorityFilter}&select=id,query,source,language,min_price_per_pack_mxn,max_price_per_pack_mxn,require_trusted_fulfillment,priority`,
    { headers: restHeaders(serviceKey) },
  )
  if (!list.ok) {
    return { scanned: 0, upserted: 0, alerted: 0, skipped: 0, errors: ['No pude leer las búsquedas'] }
  }
  const watches = (await list.json()) as WatchQuery[]
  let upserted = 0
  let alerted = 0
  let skipped = 0
  const errors: string[] = []

  for (const watch of watches) {
    const minPack = asMoney(watch.min_price_per_pack_mxn) ?? 75
    const maxPack = asMoney(watch.max_price_per_pack_mxn) ?? 165
    const search = await searchMercadoLibre(watch.query)
    if (search.error) {
      errors.push(`${watch.query}: ${search.error}`)
      continue
    }

    for (const item of search.items) {
      const title = item.title?.trim() ?? ''
      if (!title || blockedTitle(title)) {
        skipped += 1
        continue
      }

      const trust = fulfillmentOf(item)
      const trustedOk = watch.require_trusted_fulfillment
        ? trust.isOfficial || trust.isFull
        : trust.isOfficial || trust.isFull || trust.isGreenSeller
      if (!trustedOk) {
        skipped += 1
        continue
      }

      const inferred = inferSealedMeta(title, watch.language)
      const packsCount = inferred.packsCount
      const price = typeof item.price === 'number' ? item.price : null
      if (packsCount == null || packsCount <= 0 || price == null || price <= 0) {
        skipped += 1
        continue
      }
      const pricePerPack = price / packsCount
      if (pricePerPack < minPack || pricePerPack > maxPack) {
        skipped += 1
        continue
      }

      const saved = await upsertMlProduct(url, serviceKey, watch, item, packsCount, trust.fulfillmentType, trust.sellerBadge)
      if (!saved) {
        skipped += 1
        continue
      }
      upserted += 1

      const shouldAlert = saved.isNew || saved.lastAlerted == null || price < saved.lastAlerted
      if (!shouldAlert) continue
      if (await notifyDeal(url, serviceKey, saved.id)) alerted += 1
    }
  }

  return { scanned: watches.length, upserted, alerted, skipped, errors }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !serviceKey || !authorized(req, serviceKey)) {
    return json({ error: 'No autorizado' }, 401)
  }

  let priority: 'hot' | 'normal' | 'all' = 'hot'
  try {
    const body = (await req.json()) as { priority?: unknown }
    if (body.priority === 'normal') priority = 'normal'
    if (body.priority === 'all') priority = 'all'
  } catch {
    priority = 'hot'
  }

  const productPriority = priority === 'all' ? null : priority
  const productQuery = productPriority
    ? `${url}/rest/v1/sealed_products?priority=eq.${productPriority}&country_code=eq.MX&select=id,product_name,language,best_price_mxn,last_alerted_price_mxn,in_stock,tcgcsv_group_id`
    : `${url}/rest/v1/sealed_products?country_code=eq.MX&select=id,product_name,language,best_price_mxn,last_alerted_price_mxn,in_stock,tcgcsv_group_id`

  const list = await fetch(productQuery, { headers: restHeaders(serviceKey) })
  if (!list.ok) return json({ error: 'No pude leer productos' }, 502)
  const rows = (await list.json()) as SealedRow[]

  const rate = await usdToMxn()
  const catalogs = new Map<string, { products: TcgcsvProduct[]; prices: TcgcsvPrice[] }>()
  let updated = 0
  let alerted = 0

  for (const row of rows) {
    let price = asMoney(row.best_price_mxn)
    if (row.tcgcsv_group_id) {
      const categoryId = row.language === 'JP' ? 85 : 3
      const key = `${categoryId}:${row.tcgcsv_group_id}`
      if (!catalogs.has(key)) catalogs.set(key, await catalog(categoryId, row.tcgcsv_group_id))
      const found = catalogs.get(key)
      const usd = found ? matchPrice(row.product_name, found.products, found.prices) : null
      if (usd != null) {
        const next = Math.round(usd * rate * 100) / 100
        if (price == null || Math.abs(next - price) >= 1) {
          price = next
          await fetch(`${url}/rest/v1/sealed_products?id=eq.${encodeURIComponent(row.id)}`, {
            method: 'PATCH',
            headers: restHeaders(serviceKey, {
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            }),
            body: JSON.stringify({ best_price_mxn: next, updated_at: new Date().toISOString() }),
          })
          updated += 1
        }
      }
    }

    const lastAlerted = asMoney(row.last_alerted_price_mxn)
    const shouldAlert = row.in_stock && price != null && (lastAlerted == null || price < lastAlerted)
    if (!shouldAlert) continue
    if (await notifyDeal(url, serviceKey, row.id)) alerted += 1
  }

  const scan = await scanWatchQueries(url, serviceKey, priority)
  return json({
    priority,
    checked: rows.length,
    updated,
    alerted: alerted + scan.alerted,
    queries: scan.scanned,
    upserted: scan.upserted,
    skipped: scan.skipped,
    errors: scan.errors,
  })
})
