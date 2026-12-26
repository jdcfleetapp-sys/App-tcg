import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { appCors, discardingBody, isAdmin, isServiceCall, readJsonLimited } from '../_shared/guard.ts'

const MAX_BODY_BYTES = 1024

const TCGCSV_HEADERS = {
  accept: 'application/json',
  'user-agent': 'app-tcg/0.1',
}

type SealedRow = {
  id: string
  product_name: string
  language: string
  best_price_mxn: number | string | null
  last_alerted_price_mxn: number | string | null
  in_stock: boolean
  tcgcsv_group_id: number | null
}

type TcgcsvProduct = { productId?: number; name?: string }
type TcgcsvPrice = { productId?: number; marketPrice?: number | null; midPrice?: number | null }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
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

// La llaman el botón de administrador de la app y las tareas del servidor: CORS solo para la app.
Deno.serve(discardingBody(async (req) => {
  const cors = appCors(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const response = await scan(req)
  for (const [name, value] of Object.entries(cors)) response.headers.set(name, value)
  return response
}))

async function scan(req: Request): Promise<Response> {
  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !serviceKey) return json({ error: 'Servidor sin configurar' }, 500)
  try {
    if (!isServiceCall(req, serviceKey) && !(await isAdmin(req, { url, key: serviceKey }))) {
      return json({ error: 'No autorizado' }, 401)
    }
  } catch (error) {
    console.error('admin', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'No pude comprobar tu cuenta. Intenta otra vez.' }, 503)
  }

  let priority: 'hot' | 'normal' | 'all' = 'hot'
  try {
    const body = await readJsonLimited(req, MAX_BODY_BYTES)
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
  }

  // Las búsquedas guardadas las lee solo el radar local de Amazon MX.
  return json({
    priority,
    checked: rows.length,
    updated,
    // Telegram solo avisa de Amazon MX, y eso lo decide el radar local.
    alerted: 0,
    queries: 0,
    upserted: 0,
    skipped: 0,
    errors: [],
  })
}
