import { calculateCardPrices, storedLatamMxn, type CardLanguage } from './priceEngine.ts'
import { variantOfPrice } from './cardVariants.ts'
import { dedupe } from '../lib/inflight.ts'
import { readAllRows } from '../lib/readAllRows.ts'
import { supabase } from '../platform/platform.ts'
import { getFxRates } from './fx.ts'
import { isSheetPrice } from '../catalog/tcgdex.ts'
import { quoteLanguageForCard } from '../catalog/sets.ts'
import { CHIP_DAYS, isNotableChange, type PortfolioSeries, type PriceChange, type PriceHistoryPoint } from './priceChange.ts'
import { mexicoDay } from './mexicoDay.ts'

const deltaMemory = new Map<string, Map<string, PriceDelta>>()
const quoteMemory = new Map<string, Map<string, CachedQuote>>()

function cacheKey(cardIds: string[], language: CardLanguage): string {
  return `${language}:${[...new Set(cardIds.filter((id) => id.trim()))].sort().join(',')}`
}

const historyMemory = new Map<string, PriceHistoryPoint[]>()

export async function loadCardPriceHistory(
  cardId: string,
  variant: string,
  language: CardLanguage,
  isBase = true,
): Promise<PriceHistoryPoint[]> {
  const key = `${cardId}:${variant}:${language}`
  const cached = historyMemory.get(key)
  if (cached) return cached
  return dedupe(`card-history:${key}`, async () => {
    const hit = historyMemory.get(key)
    if (hit) return hit
    const points = await readHistory(cardId, variant, language)
    // La serie `normal` guarda la variante base: solo ella puede usarla como respaldo.
    const rows = points.length > 0 || variant === 'normal' || !isBase ? points : await readHistory(cardId, 'normal', language)
    historyMemory.set(key, rows)
    return rows
  })
}

async function readHistory(
  cardId: string,
  variant: string,
  language: CardLanguage,
): Promise<PriceHistoryPoint[]> {
  const since = daysAgo(370)
  const { data, error } = await supabase
    .from('card_price_history')
    .select('recorded_at, base_en_mxn, latam_mxn')
    .eq('card_id', cardId)
    .eq('variant', variant)
    .gte('recorded_at', since)
    .order('recorded_at', { ascending: true })
    .abortSignal(AbortSignal.timeout(9000))
  if (error) throw new Error(error.message)

  const points: PriceHistoryPoint[] = []
  for (const row of data ?? []) {
    const latam = asNumber(row.latam_mxn)
    const base = asNumber(row.base_en_mxn)
    const mxn = priceFor(language, base, latam)
    if (mxn == null || typeof row.recorded_at !== 'string') continue
    points.push({ recordedAt: row.recorded_at, mxn })
  }
  return points
}

export type PriceDelta = PriceChange

const TOP_GAINER_MIN = 8

export function orderTopGainers<T extends { id: string }>(
  cards: T[],
  deltas: Map<string, PriceDelta>,
): T[] | null {
  const ranked = cards
    .filter((card) => {
      const delta = deltas.get(card.id)
      return delta != null && delta.deltaMxn > 0 && isNotableChange(delta)
    })
    .sort((left, right) => (deltas.get(right.id)?.deltaMxn ?? 0) - (deltas.get(left.id)?.deltaMxn ?? 0))
  if (ranked.length < TOP_GAINER_MIN) return null
  const seen = new Set(ranked.map((card) => card.id))
  return [...ranked, ...cards.filter((card) => !seen.has(card.id))]
}

type HistoryLine = {
  cardId: string
  variant: string
  language: CardLanguage
  quantity: number
}

/** El precio LATAM solo es de las cartas ES-LATAM: EN y JP usan el base. */
function priceFor(language: CardLanguage, base: number | null, latam: number | null): number | null {
  return language === 'ES-LATAM' ? storedLatamMxn(base, latam) : (base ?? latam)
}

type SeriesPoint = { day: string; en: number | null; latam: number | null }

/** Historial por `carta:variante`, del día más viejo al más nuevo. */
async function readSeries(cardIds: string[], sinceDay: string): Promise<Map<string, SeriesPoint[]>> {
  const grouped = new Map<string, SeriesPoint[]>()
  for (const slice of chunks(cardIds, 40)) {
    const rows = await readAllRows((from, to) =>
      supabase
        .from('card_price_history')
        .select('card_id, variant, recorded_at, base_en_mxn, latam_mxn')
        .in('card_id', slice)
        .gte('recorded_at', sinceDay)
        .order('recorded_at', { ascending: true })
        .order('card_id', { ascending: true })
        .order('variant', { ascending: true })
        .range(from, to)
        .abortSignal(AbortSignal.timeout(9000)),
    ).catch((error: { message: string }) => {
      throw new Error(error.message)
    })
    for (const row of rows) {
      if (typeof row.card_id !== 'string' || typeof row.recorded_at !== 'string') continue
      const variant = typeof row.variant === 'string' && row.variant.trim() ? row.variant : 'normal'
      const key = `${row.card_id}:${variant}`
      const series = grouped.get(key) ?? []
      series.push({ day: row.recorded_at, en: asNumber(row.base_en_mxn), latam: asNumber(row.latam_mxn) })
      grouped.set(key, series)
    }
  }
  return grouped
}

const portfolioMemory = new Map<string, PortfolioSeries[]>()

/** Historial de cada línea de la carpeta. `portfolioHistoryView` lo suma sin mezclar cartas con distinto historial. */
export async function loadPortfolioSeries(lines: HistoryLine[]): Promise<PortfolioSeries[]> {
  if (lines.length === 0) return []
  const cardIds = [...new Set(lines.map((line) => line.cardId).filter(Boolean))]
  const key = lines
    .map((line) => `${line.cardId}:${line.variant}:${line.language}:${line.quantity}`)
    .sort()
    .join('|')
  const cached = portfolioMemory.get(key)
  if (cached) return cached

  const grouped = await readSeries(cardIds, daysAgo(370))
  const series = lines.map((line) => ({
    quantity: line.quantity,
    points: seriesOf(line, grouped).flatMap((point) => {
      const mxn = priceFor(line.language, point.en, point.latam)
      return mxn == null ? [] : [{ recordedAt: point.day, mxn }]
    }),
  }))
  portfolioMemory.set(key, series)
  return series
}

function seriesOf(line: Omit<HistoryLine, 'quantity'>, grouped: Map<string, SeriesPoint[]>): SeriesPoint[] {
  return grouped.get(`${line.cardId}:${line.variant}`) ?? grouped.get(`${line.cardId}:normal`) ?? []
}

function daysAgo(days: number): string {
  const today = mexicoDay()
  const cutoff = new Date(`${today}T12:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - days)
  return cutoff.toISOString().slice(0, 10)
}

function lineMonthChange(
  line: Omit<HistoryLine, 'quantity'>,
  grouped: Map<string, SeriesPoint[]>,
  targetDay: string,
): { past: number; current: number } | null {
  const series = seriesOf(line, grouped)
  const latest = series[series.length - 1]
  const earlier = [...series].reverse().find((point) => point.day <= targetDay)
  if (!latest || !earlier || latest.day === earlier.day) return null
  const current = priceFor(line.language, latest.en, latest.latam)
  const past = priceFor(line.language, earlier.en, earlier.latam)
  return current == null || past == null ? null : { past, current }
}

/** Variación de cada línea en 30 días, por `cardId`. Sin dos días que comparar, la carta no aparece. */
export async function loadMonthDeltas(lines: Omit<HistoryLine, 'quantity'>[]): Promise<Map<string, PriceDelta>> {
  const deltas = new Map<string, PriceDelta>()
  if (lines.length === 0) return deltas
  const grouped = await readSeries([...new Set(lines.map((line) => line.cardId))], daysAgo(40))
  for (const line of lines) {
    const change = lineMonthChange(line, grouped, daysAgo(30))
    if (!change || change.past === 0) continue
    const deltaMxn = change.current - change.past
    deltas.set(line.cardId, { deltaMxn, deltaPct: (deltaMxn / change.past) * 100 })
  }
  return deltas
}

export type CachedQuote = {
  priceMxn: number | null
  rarity: string | null
  label?: string | null
  tcgUsd?: number | null
  cmEur?: number | null
  /** Variante del precio mostrado; null si la fuente no la dice. */
  variantId?: string | null
  /** Guardado hace menos de un día con las dos fuentes: es el mismo que muestra la ficha. */
  current?: boolean
}

/** Días de más que se aceptan si el día exacto no tiene registro. */
const CHIP_SLACK_DAYS = 3

/** Cambio de cada carta en `CHIP_DAYS` días. Sin un precio de esa fecha, la carta no aparece. */
export async function loadPriceDeltas(cardIds: string[], language: CardLanguage): Promise<Map<string, PriceDelta>> {
  const key = cacheKey(cardIds, language)
  const cached = deltaMemory.get(key)
  if (cached) return new Map(cached)
  return dedupe(`price-deltas:${key}`, async () => {
    const hit = deltaMemory.get(key)
    if (hit) return new Map(hit)
    const deltas = new Map<string, PriceDelta>()
    const grouped = new Map<string, { day: string; mxn: number }[]>()
    const sinceDay = daysAgo(CHIP_DAYS + CHIP_SLACK_DAYS)
    const targetDay = daysAgo(CHIP_DAYS)
    let failed = false
    for (const slice of chunks(cardIds, 30)) {
      let rows: Record<string, unknown>[]
      try {
        rows = await readAllRows((from, to) =>
          supabase
            .from('card_price_history')
            .select('card_id, recorded_at, base_en_mxn, latam_mxn')
            .in('card_id', slice)
            .eq('variant', 'normal')
            .gte('recorded_at', sinceDay)
            .order('recorded_at', { ascending: false })
            .order('card_id', { ascending: true })
            .range(from, to)
            .abortSignal(AbortSignal.timeout(9000)),
        )
      } catch {
        failed = true
        continue
      }
      for (const row of rows) {
        if (typeof row.card_id !== 'string' || typeof row.recorded_at !== 'string') continue
        const latam = asNumber(row.latam_mxn)
        const base = asNumber(row.base_en_mxn)
        const mxn = priceFor(await quoteLanguageForCard(row.card_id, language), base, latam)
        if (mxn == null) continue
        const series = grouped.get(row.card_id) ?? []
        if (series.some((point) => point.day === row.recorded_at)) continue
        series.push({ day: row.recorded_at, mxn })
        grouped.set(row.card_id, series)
      }
    }
    for (const [cardId, series] of grouped) {
      const latest = series[0]
      const previous = series.find((point) => point.day <= targetDay)
      if (!latest || !previous || latest === previous || previous.mxn === 0) continue
      const deltaMxn = latest.mxn - previous.mxn
      if (deltaMxn === 0) continue
      deltas.set(cardId, { deltaMxn, deltaPct: (deltaMxn / previous.mxn) * 100 })
    }
    if (!failed) deltaMemory.set(key, deltas)
    return new Map(deltas)
  })
}

export async function loadCachedQuotes(cardIds: string[], language: CardLanguage): Promise<Map<string, CachedQuote>> {
  const key = cacheKey(cardIds, language)
  const cached = quoteMemory.get(key)
  if (cached) return new Map(cached)
  return dedupe(`cached-quotes:${key}`, async () => {
    const hit = quoteMemory.get(key)
    if (hit) return new Map(hit)
    const quotes = new Map<string, CachedQuote>()
    let failed = false
    const fx = await getFxRates().catch(() => null)
    for (const slice of chunks(cardIds, 60)) {
      const { data, error } = await supabase
        .from('card_prices_cache')
        .select('card_id, rarity, base_en_mxn, latam_mxn, tcg_usd, cm_eur, variants_pricing, updated_at')
        .in('card_id', slice)
        .abortSignal(AbortSignal.timeout(9000))
      if (error) {
        failed = true
        continue
      }
      for (const row of data ?? []) {
        if (typeof row.card_id !== 'string') continue
        const latam = asNumber(row.latam_mxn)
        const base = asNumber(row.base_en_mxn)
        const rarity = typeof row.rarity === 'string' && row.rarity.trim() ? row.rarity.trim() : null
        const tcgUsd = asNumber(row.tcg_usd)
        const cmEur = asNumber(row.cm_eur)
        let priceMxn =
          fx && (tcgUsd != null || cmEur != null)
            ? calculateCardPrices({
                tcgUsd,
                marketUsd: tcgUsd,
                cmEur,
                usdToMxn: fx.usdToMxn,
                eurToMxn: fx.eurToMxn,
                rarity: rarity ?? '',
                condition: 'NM',
                language,
              }).intercambio
            : priceFor(language, base, latam)
        quotes.set(row.card_id, {
          priceMxn,
          rarity,
          tcgUsd,
          cmEur,
          variantId: variantOfPrice(row.variants_pricing, tcgUsd, cmEur),
          current: isSheetPrice(row.updated_at, row.variants_pricing),
        })
      }
    }
    if (!failed && quotes.size > 0) quoteMemory.set(key, quotes)
    return new Map(quotes)
  })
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
