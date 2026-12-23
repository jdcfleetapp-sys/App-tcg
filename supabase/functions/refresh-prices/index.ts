import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { readSetQuotes, stringMap, type SetQuote, type TcgcsvCardImages } from '../../../src/services/setMarket.ts'
import { authUser, BodyTooLarge, discardingBody, limitFrom, readJsonLimited, reserveQuota, serviceHeaders, type Service } from '../_shared/guard.ts'
import { isCardId, resolveCard, type SourceCard } from '../_shared/cardSource.ts'
import { isFreshPrice, needsMarketImage, priceRow, type Fx, type PriceRow, type StoredPrice } from './prices.ts'

/**
 * Único camino por el que la app actualiza `card_prices_cache` (y, por su trigger, `card_price_history`).
 * Recibe solo ids: nombres, fotos y precios se leen aquí de TCGdex y TCGCSV.
 */
const MAX_CARDS = 40
const MAX_BODY = 8 * 1024
const DAILY_CARDS = 1500
const FX_TTL_MS = 6 * 60 * 60 * 1000

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

let fxMemory: { savedAt: number; fx: Fx } | null = null

async function loadFx(): Promise<Fx> {
  if (fxMemory && Date.now() - fxMemory.savedAt < FX_TTL_MS) return fxMemory.fx
  const rate = async (currency: string) => {
    const response = await fetch(`https://open.er-api.com/v6/latest/${currency}`, { signal: AbortSignal.timeout(9000) })
    const body = (await response.json()) as { rates?: { MXN?: unknown } }
    const value = body.rates?.MXN
    if (typeof value !== 'number' || !(value > 0)) throw new Error(`fx ${currency}`)
    return value
  }
  const [usdToMxn, eurToMxn] = await Promise.all([rate('USD'), rate('EUR')])
  fxMemory = { savedAt: Date.now(), fx: { usdToMxn, eurToMxn } }
  return fxMemory.fx
}

/** `tcgcsv-prices` lee TCGCSV en el servidor y ya guarda los catálogos en memoria. */
async function tcgcsv(service: Service, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await fetch(`${service.url}/functions/v1/tcgcsv-prices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`tcgcsv-prices ${response.status}`)
  }
  return (await response.json()) as Record<string, unknown>
}

async function readStored(service: Service, ids: string[]): Promise<Map<string, StoredPrice>> {
  const params = new URLSearchParams({
    select: 'card_id,image_url,tcg_usd,cm_eur,variants_pricing,updated_at',
    card_id: `in.(${ids.map((id) => `"${id}"`).join(',')})`,
  })
  const response = await fetch(`${service.url}/rest/v1/card_prices_cache?${params}`, { headers: serviceHeaders(service) })
  if (!response.ok) throw new Error(`cache ${response.status}`)
  const rows = (await response.json()) as StoredPrice[]
  return new Map(rows.map((row) => [row.card_id, row]))
}

async function writeRows(service: Service, rows: PriceRow[]): Promise<void> {
  if (rows.length === 0) return
  const response = await fetch(`${service.url}/rest/v1/card_prices_cache?on_conflict=card_id`, {
    method: 'POST',
    headers: { ...serviceHeaders(service), Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(rows),
  })
  if (!response.ok) throw new Error(`cache write ${response.status}`)
}

async function pool<T>(items: T[], size: number, task: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: Math.min(size, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await task(item)
    }),
  )
}

Deno.serve(discardingBody(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !key) return json({ error: 'El servicio no está disponible.' }, 503)
  const service: Service = { url, key }

  try {
    const user = await authUser(req, service)
    if (!user) return json({ error: 'Inicia sesión para actualizar precios.' }, 401)

    let body: Record<string, unknown>
    try {
      body = await readJsonLimited(req, MAX_BODY)
    } catch (error) {
      if (error instanceof BodyTooLarge) return json({ error: 'Demasiadas cartas.' }, 413)
      return json({ error: 'Solicitud no válida.' }, 400)
    }
    const input = Array.isArray(body.cardIds) ? body.cardIds : []
    if (input.length === 0 || input.length > MAX_CARDS || !input.every(isCardId)) {
      return json({ error: 'Solicitud no válida.' }, 400)
    }
    const ids = [...new Set(input)]

    const stored = await readStored(service, ids)
    const stale = ids.filter((id) => !isFreshPrice(stored.get(id), Date.now()))
    if (stale.length === 0) return json({ updated: [], missing: [], failed: [] })

    const limit = limitFrom(Deno.env.get('PRICES_DAILY_LIMIT'), DAILY_CARDS)
    const quota = await reserveQuota(service, `prices:${user.id}`, limit, stale.length)
    if (quota === 'limited') return json({ error: 'Llegaste al límite de precios de hoy.' }, 429)
    if (quota === 'unavailable') return json({ error: 'No pude comprobar el límite. Intenta más tarde.' }, 503)

    const fx = await loadFx()
    const missing: string[] = []
    const failed: string[] = []
    const bySet = new Map<string, SourceCard[]>()
    await pool(stale, 8, async (id) => {
      try {
        const card = await resolveCard(id)
        if (!card) {
          missing.push(id)
          return
        }
        const group = `${card.japanese}:${card.setId}`
        bySet.set(group, [...(bySet.get(group) ?? []), card])
      } catch {
        failed.push(id)
      }
    })

    const rows: PriceRow[] = []
    await pool([...bySet.values()], 3, async (cards) => {
      const { setId, setNameEn: first, japanese } = cards[0]
      const setNameEn = first || cards.find((card) => card.setNameEn)?.setNameEn || ''
      const market = japanese ? { market: 'jp', lang: 'ja' } : {}
      try {
        let quotes: SetQuote[] = []
        let images: TcgcsvCardImages = { byNumber: {}, byName: {} }
        if (setNameEn) {
          const found = await tcgcsv(service, { mode: 'quotes', setId, setNameEn, ...market })
          quotes = readSetQuotes(Array.isArray(found.quotes) ? found.quotes : [])
        }
        if (cards.some(needsMarketImage)) {
          const media = await tcgcsv(service, { mode: 'media', setCode: setId, setNameEn, needCover: false, ...market })
          const maps = media.cardImages as { byNumber?: unknown; byName?: unknown } | undefined
          images = { byNumber: stringMap(maps?.byNumber), byName: stringMap(maps?.byName) }
        }
        for (const card of cards) {
          const row = priceRow(card, quotes, images, stored.get(card.cardId), fx, new Date())
          if (row) rows.push(row)
        }
      } catch (error) {
        // Sin respuesta de TCGCSV no se escribe: guardaría un precio peor por todo un día.
        console.error('refresh-prices', setId, error instanceof Error ? error.message : 'unknown')
        failed.push(...cards.map((card) => card.cardId))
      }
    })
    await writeRows(service, rows)
    return json({ updated: rows.map((row) => row.card_id), missing, failed })
  } catch (error) {
    console.error('refresh-prices', error instanceof Error ? error.message : 'unknown')
    return json({ error: 'No pude actualizar los precios.' }, 502)
  }
}))
