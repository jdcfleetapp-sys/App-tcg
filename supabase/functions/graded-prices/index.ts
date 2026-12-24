import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { authUser, discardingBody, isPro, limitFrom, readJsonLimited, reserveQuota, serviceHeaders, type AuthUser, type Service } from '../_shared/guard.ts'
import { isCardId, resolveCard } from '../_shared/cardSource.ts'

const CACHE_TTL_MS = 72 * 60 * 60 * 1000
const API_URL = 'https://www.pokemonpricetracker.com/api/v2/cards'
/** Consultas nuevas a PokemonPriceTracker por cuenta y día. Lo guardado no cuenta. */
const DAILY_LIMIT = 30
const PRO_DAILY_LIMIT = 100
const COMPANIES = ['PSA', 'BGS', 'CGC', 'TAG', 'ACE', 'SGC'] as const

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type CacheRow = {
  cache_key: string
  card_id: string
  grading_company: string
  grade: string
  median_usd: number | string | null
  sample_count: number
  source: string
  updated_at: string
}

type GradeSale = {
  count?: unknown
  medianPrice?: unknown
}

type TrackerCard = {
  name?: unknown
  setName?: unknown
  cardNumber?: unknown
  tcgPlayerId?: unknown
  ebay?: { salesByGrade?: Record<string, GradeSale> }
}

/** Los grados que ofrece la app: `9.5`, `10`, `Pristine 10`, `Black Label 10`. */
const GRADE = /^(?:(?:Pristine|Black Label) 10|10|[1-9](?:\.5)?)$/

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

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value)
    return Number.isFinite(numeric) ? numeric : null
  }
  return null
}

function cacheKey(cardId: string, company: string, grade: string): string {
  return `${cardId}:${company}:${grade}`
}

function fresh(updatedAt: string): boolean {
  const stamp = Date.parse(updatedAt)
  return Number.isFinite(stamp) && Date.now() - stamp < CACHE_TTL_MS
}

function serviceConfig(): Service | null {
  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !key) return null
  return { url, key }
}

async function readCache(cardId: string): Promise<CacheRow[]> {
  const service = serviceConfig()
  if (!service) return []
  const response = await fetch(
    `${service.url}/rest/v1/graded_prices_cache?card_id=eq.${encodeURIComponent(cardId)}&select=cache_key,card_id,grading_company,grade,median_usd,sample_count,source,updated_at`,
    { headers: serviceHeaders(service) },
  )
  if (!response.ok) return []
  const rows = (await response.json()) as CacheRow[]
  return Array.isArray(rows) ? rows : []
}

async function writeCache(rows: CacheRow[]): Promise<void> {
  const service = serviceConfig()
  if (!service || rows.length === 0) return
  await fetch(`${service.url}/rest/v1/graded_prices_cache?on_conflict=cache_key`, {
    method: 'POST',
    headers: {
      ...serviceHeaders(service),
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(rows),
  })
}

function payloadFromRow(row: CacheRow | undefined, cached: boolean) {
  const median = asNumber(row?.median_usd)
  return {
    available: true,
    medianUsd: median != null && median > 0 ? median : null,
    sampleCount: Math.max(0, Math.trunc(asNumber(row?.sample_count) ?? 0)),
    source: row?.source ?? 'pokemonpricetracker',
    cached,
  }
}

function parseGradeKey(key: string): { company: string; grade: string } | null {
  const match = /^(psa|bgs|cgc|sgc|tag|ace)(\d+(?:_\d+)?)$/i.exec(key.trim())
  if (!match?.[1] || !match[2]) return null
  return {
    company: match[1].toUpperCase(),
    grade: match[2].replace('_', '.'),
  }
}

function normalizeNumber(value: string): string {
  const left = value.split('/')[0]?.trim() ?? ''
  return left.replace(/^0+/, '') || left
}

function namesClose(left: string, right: string): boolean {
  const a = left.toLowerCase().replace(/[^a-z0-9]+/g, '')
  const b = right.toLowerCase().replace(/[^a-z0-9]+/g, '')
  return Boolean(a && b && (a.includes(b) || b.includes(a)))
}

function pickCard(cards: TrackerCard[], input: { name: string; setName: string; localId: string }): TrackerCard | null {
  if (cards.length === 0) return null
  const wantedNumber = normalizeNumber(input.localId)
  const ranked = cards.filter((card) => {
    const number = typeof card.cardNumber === 'string' ? normalizeNumber(card.cardNumber) : ''
    const setName = typeof card.setName === 'string' ? card.setName : ''
    const name = typeof card.name === 'string' ? card.name : ''
    const numberOk = !wantedNumber || !number || number === wantedNumber
    const setOk = !input.setName || !setName || namesClose(setName, input.setName)
    const nameOk = !input.name || !name || namesClose(name, input.name)
    return numberOk && setOk && nameOk
  })
  if (ranked[0]) return ranked[0]
  if (input.localId || input.setName) return null
  return cards[0] ?? null
}

async function fetchTracker(url: string, apiKey: string): Promise<{ status: number; cards: TrackerCard[] }> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  if (response.status === 429) return { status: 429, cards: [] }
  if (!response.ok) throw new Error(`PokemonPriceTracker ${response.status}`)
  const body = (await response.json()) as { data?: unknown }
  if (Array.isArray(body.data)) return { status: response.status, cards: body.data as TrackerCard[] }
  if (body.data && typeof body.data === 'object') return { status: response.status, cards: [body.data as TrackerCard] }
  return { status: response.status, cards: [] }
}

function rowsFromCard(cardId: string, card: TrackerCard, requestedCompany: string, requestedGrade: string): CacheRow[] {
  const now = new Date().toISOString()
  const sales = card.ebay?.salesByGrade ?? {}
  const rows = new Map<string, CacheRow>()

  for (const [key, sale] of Object.entries(sales)) {
    const parsed = parseGradeKey(key)
    if (!parsed || !(COMPANIES as readonly string[]).includes(parsed.company)) continue
    const median = asNumber(sale?.medianPrice)
    const count = Math.max(0, Math.trunc(asNumber(sale?.count) ?? 0))
    const cache_key = cacheKey(cardId, parsed.company, parsed.grade)
    rows.set(cache_key, {
      cache_key,
      card_id: cardId,
      grading_company: parsed.company,
      grade: parsed.grade,
      median_usd: median != null && median > 0 ? median : null,
      sample_count: count,
      source: 'pokemonpricetracker',
      updated_at: now,
    })
  }

  const requestedKey = cacheKey(cardId, requestedCompany, requestedGrade)
  if (!rows.has(requestedKey)) {
    rows.set(requestedKey, {
      cache_key: requestedKey,
      card_id: cardId,
      grading_company: requestedCompany,
      grade: requestedGrade,
      median_usd: null,
      sample_count: 0,
      source: 'pokemonpricetracker',
      updated_at: now,
    })
  }

  return [...rows.values()]
}

Deno.serve(discardingBody(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ available: false, reason: 'method' }, 405)

  const service = serviceConfig()
  if (!service) return json({ available: false, reason: 'not_configured' }, 503)
  let user: AuthUser | null
  try {
    user = await authUser(req, service)
  } catch {
    return json({ available: false, reason: 'upstream' }, 503)
  }
  if (!user) return json({ available: false, reason: 'unauthorized' }, 401)

  let body: Record<string, unknown>
  try {
    body = await readJsonLimited(req, 4096)
  } catch {
    return json({ available: false, reason: 'bad_request' }, 400)
  }

  // Del navegador solo se usan el id y el grado: nombre, expansión y número se leen de TCGdex.
  const cardId = body.cardId
  const company = clip(body.company, 8).toUpperCase()
  const grade = clip(body.grade, 40)
  if (!isCardId(cardId) || !(COMPANIES as readonly string[]).includes(company) || !GRADE.test(grade)) {
    return json({ available: false, reason: 'bad_request' }, 400)
  }

  const cachedRows = await readCache(cardId)
  const requested = cachedRows.find((row) => row.cache_key === cacheKey(cardId, company, grade))
  if (requested && fresh(requested.updated_at)) {
    return json(payloadFromRow(requested, true))
  }
  if (cachedRows.some((row) => fresh(row.updated_at))) {
    return json(payloadFromRow(requested, true))
  }

  const apiKey = Deno.env.get('POKEMON_PRICE_TRACKER_API_KEY')?.trim()
  if (!apiKey) return json({ available: false, reason: 'not_configured' })

  try {
    const free = limitFrom(Deno.env.get('GRADED_DAILY_LIMIT'), DAILY_LIMIT)
    const limit = (await isPro(service, user.id)) ? Math.max(free, PRO_DAILY_LIMIT) : free
    const quota = await reserveQuota(service, `graded:${user.id}`, limit)
    if (quota === 'limited') return json({ available: false, reason: 'daily_limit' }, 429)
    if (quota === 'unavailable') return json({ available: false, reason: 'upstream' }, 503)

    const source = await resolveCard(cardId)
    if (!source) return json({ available: false, reason: 'unknown_card' }, 404)

    const { nameEn: name, setNameEn: setName, localId } = source
    const params = new URLSearchParams({ includeEbay: 'true', limit: '5', search: [name, localId, setName].filter(Boolean).join(' ') })
    if (source.japanese) params.set('language', 'japanese')

    const result = await fetchTracker(`${API_URL}?${params.toString()}`, apiKey)
    if (result.status === 429) return json({ available: false, reason: 'rate_limited' })

    const card = pickCard(result.cards, { name, setName, localId })
    const rows = card
      ? rowsFromCard(cardId, card, company, grade)
      : [
          {
            cache_key: cacheKey(cardId, company, grade),
            card_id: cardId,
            grading_company: company,
            grade,
            median_usd: null,
            sample_count: 0,
            source: 'pokemonpricetracker',
            updated_at: new Date().toISOString(),
          },
        ]
    await writeCache(rows)
    const saved = rows.find((row) => row.cache_key === cacheKey(cardId, company, grade))
    return json(payloadFromRow(saved, false))
  } catch {
    return json({ available: false, reason: 'upstream' })
  }
}))
