import type { CardLanguage } from '../engine/priceEngine'
import { supabase } from '../lib/supabase'

export type PriceHistoryPoint = {
  recordedAt: string
  mxn: number
}

export async function loadCardPriceHistory(
  cardId: string,
  variant: string,
  language: CardLanguage,
): Promise<PriceHistoryPoint[]> {
  const points = await readHistory(cardId, variant, language)
  if (points.length > 0 || variant === 'normal') return points
  return readHistory(cardId, 'normal', language)
}

async function readHistory(
  cardId: string,
  variant: string,
  language: CardLanguage,
): Promise<PriceHistoryPoint[]> {
  const since = new Date()
  since.setUTCDate(since.getUTCDate() - 370)
  const { data, error } = await supabase
    .from('card_price_history')
    .select('recorded_at, base_en_mxn, latam_mxn')
    .eq('card_id', cardId)
    .eq('variant', variant)
    .gte('recorded_at', since.toISOString().slice(0, 10))
    .order('recorded_at', { ascending: true })
  if (error) throw new Error(error.message)

  const points: PriceHistoryPoint[] = []
  for (const row of data ?? []) {
    const latam = asNumber(row.latam_mxn)
    const base = asNumber(row.base_en_mxn)
    const mxn = language === 'EN' ? (base ?? latam) : (latam ?? base)
    if (mxn == null || typeof row.recorded_at !== 'string') continue
    points.push({ recordedAt: row.recorded_at, mxn })
  }
  return points
}

export type PriceDelta = {
  deltaMxn: number
  deltaPct: number
}

export type CachedQuote = {
  priceMxn: number | null
  rarity: string | null
}

export async function loadPriceDeltas(cardIds: string[], language: CardLanguage): Promise<Map<string, PriceDelta>> {
  const deltas = new Map<string, PriceDelta>()
  const grouped = new Map<string, { day: string; mxn: number }[]>()
  const since = new Date()
  since.setUTCDate(since.getUTCDate() - 21)
  const sinceDay = since.toISOString().slice(0, 10)
  for (const slice of chunks(cardIds, 30)) {
    const { data, error } = await supabase
      .from('card_price_history')
      .select('card_id, recorded_at, base_en_mxn, latam_mxn')
      .in('card_id', slice)
      .eq('variant', 'normal')
      .gte('recorded_at', sinceDay)
      .order('recorded_at', { ascending: false })
    if (error) continue
    for (const row of data ?? []) {
      if (typeof row.card_id !== 'string' || typeof row.recorded_at !== 'string') continue
      const latam = asNumber(row.latam_mxn)
      const base = asNumber(row.base_en_mxn)
      const mxn = language === 'EN' ? (base ?? latam) : (latam ?? base)
      if (mxn == null) continue
      const series = grouped.get(row.card_id) ?? []
      if (series.some((point) => point.day === row.recorded_at)) continue
      series.push({ day: row.recorded_at, mxn })
      grouped.set(row.card_id, series)
    }
  }
  for (const [cardId, series] of grouped) {
    const latest = series[0]
    const previous = series[1]
    if (!latest || !previous || previous.mxn === 0) continue
    const deltaMxn = latest.mxn - previous.mxn
    if (deltaMxn === 0) continue
    deltas.set(cardId, { deltaMxn, deltaPct: (deltaMxn / previous.mxn) * 100 })
  }
  return deltas
}

export async function loadCachedQuotes(cardIds: string[], language: CardLanguage): Promise<Map<string, CachedQuote>> {
  const quotes = new Map<string, CachedQuote>()
  for (const slice of chunks(cardIds, 60)) {
    const { data, error } = await supabase
      .from('card_prices_cache')
      .select('card_id, rarity, base_en_mxn, latam_mxn')
      .in('card_id', slice)
    if (error) continue
    for (const row of data ?? []) {
      if (typeof row.card_id !== 'string') continue
      const latam = asNumber(row.latam_mxn)
      const base = asNumber(row.base_en_mxn)
      quotes.set(row.card_id, {
        priceMxn: language === 'EN' ? (base ?? latam) : (latam ?? base),
        rarity: typeof row.rarity === 'string' && row.rarity.trim() ? row.rarity.trim() : null,
      })
    }
  }
  return quotes
}

function chunks(ids: string[], size: number): string[][] {
  const unique = [...new Set(ids.filter((id) => id.trim().length > 0))]
  const groups: string[][] = []
  for (let index = 0; index < unique.length; index += size) groups.push(unique.slice(index, index + size))
  return groups
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}
