import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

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
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

function asMoney(value: number | string | null): number | null {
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

function authorized(req: Request, serviceKey: string): boolean {
  return (req.headers.get('Authorization') ?? '') === `Bearer ${serviceKey}`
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !serviceKey || !authorized(req, serviceKey)) {
    return json({ error: 'No autorizado' }, 401)
  }

  let priority: 'hot' | 'normal' = 'hot'
  try {
    const body = (await req.json()) as { priority?: unknown }
    if (body.priority === 'normal') priority = 'normal'
  } catch {
    priority = 'hot'
  }

  const list = await fetch(
    `${url}/rest/v1/sealed_products?priority=eq.${priority}&country_code=eq.MX&select=id,product_name,language,best_price_mxn,last_alerted_price_mxn,in_stock,tcgcsv_group_id`,
    {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
    },
  )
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
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${serviceKey}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            body: JSON.stringify({ best_price_mxn: next, updated_at: new Date().toISOString() }),
          })
          updated += 1
        }
      }
    }

    const lastAlerted = asMoney(row.last_alerted_price_mxn)
    const shouldAlert =
      row.in_stock &&
      price != null &&
      (lastAlerted == null || price < lastAlerted)

    if (!shouldAlert) continue

    const notify = await fetch(`${url}/functions/v1/notify-sealed-telegram`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ id: row.id }),
    })
    if (notify.ok) {
      const result = (await notify.json()) as { sent?: boolean }
      if (result.sent) alerted += 1
    }
  }

  return json({ priority, checked: rows.length, updated, alerted })
})
