import {
  calculateCardPrices,
  type CardCondition,
  type CardLanguage,
} from '../../engine/priceEngine'
import { parseStoredVariants, type CardVariantPrice } from '../../services/cardVariants'
import { getFxRates, type FxRates } from '../../services/fx'
import { loadPriceCache, type BinderCardRow, type CachePrice } from '../../services/binders'
import { getCardVariantPrices } from '../../services/tcgdex'
import { getSetCards, listSetSeries, loadSetQuotes, quoteForCard, setIdFromCard } from '../../services/sets'
import {
  hydrateBinderCatalog,
  identityFromCache,
  isRawCardLabel,
  localIdFromCardId,
  type CatalogIdentity,
} from './binderCatalog'

export const FALLBACK_FX: FxRates = { usdToMxn: 20, eurToMxn: 21.5, source: 'fallback' }

export type PricedBinderLine = {
  id: string
  cardId: string
  name: string
  setName: string
  numberLabel: string
  imageUrl: string | null
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  pricePaid: number | null
  intercambio: number | null
  efectivo: number | null
}

export type BinderTotals = {
  intercambio: number
  efectivo: number
  quantity: number
  balance: number | null
}

export type BinderQuoteState = {
  cache: Map<string, CachePrice>
  identities: Map<string, CatalogIdentity>
  variants: Map<string, CardVariantPrice[]>
  fx: FxRates
}

function asLanguage(value: CardLanguage | null): CardLanguage {
  return value === 'EN' ? 'EN' : 'ES-LATAM'
}

function asCondition(value: CardCondition | null): CardCondition {
  if (value === 'LP' || value === 'MP' || value === 'HP' || value === 'DMG') return value
  return 'NM'
}

export function sumBinderLines(lines: PricedBinderLine[]): BinderTotals {
  let intercambio = 0
  let efectivo = 0
  let quantity = 0
  let balance = 0
  let paid = false
  for (const line of lines) {
    quantity += line.quantity
    intercambio += (line.intercambio ?? 0) * line.quantity
    efectivo += (line.efectivo ?? 0) * line.quantity
    if (line.pricePaid != null) {
      paid = true
      balance += ((line.intercambio ?? 0) - line.pricePaid) * line.quantity
    }
  }
  return { intercambio, efectivo, quantity, balance: paid ? balance : null }
}

function displayName(
  cardId: string,
  language: CardLanguage,
  cache: CachePrice | undefined,
  identity: CatalogIdentity | undefined,
): string {
  const es = identity?.nameEs || cache?.name_es
  const en = identity?.nameEn || cache?.name_en
  if (language === 'EN') {
    if (!isRawCardLabel(en, cardId)) return en!
    if (!isRawCardLabel(es, cardId)) return es!
  } else {
    if (!isRawCardLabel(es, cardId)) return es!
    if (!isRawCardLabel(en, cardId)) return en!
  }
  const localId = identity?.localId || cache?.local_id || localIdFromCardId(cardId)
  return localId ? `Carta ${localId}` : 'Carta'
}

export function lineFrom(
  card: BinderCardRow,
  cache: CachePrice | undefined,
  identity: CatalogIdentity | undefined,
  variants: CardVariantPrice[] | undefined,
  fx: FxRates,
): PricedBinderLine {
  const language = asLanguage(card.language)
  const condition = asCondition(card.condition)
  const match =
    variants?.find((item) => item.id === card.variant) ??
    variants?.find((item) => item.id === 'normal') ??
    variants?.[0]
  const quote = calculateCardPrices({
    tcgUsd: match?.tcgUsd ?? cache?.tcg_usd ?? null,
    cmEur: match?.cmEur ?? cache?.cm_eur ?? null,
    usdToMxn: fx.usdToMxn,
    eurToMxn: fx.eurToMxn,
    rarity: cache?.rarity ?? '',
    condition,
    language,
  })
  return {
    id: card.id,
    cardId: card.card_id,
    name: displayName(card.card_id, language, cache, identity),
    setName: identity?.setName || cache?.set_name || '',
    numberLabel: identity?.localId || cache?.local_id || localIdFromCardId(card.card_id),
    imageUrl: identity?.imageUrl || cache?.image_url || null,
    language,
    condition,
    variant: card.variant,
    quantity: card.quantity,
    pricePaid: card.price_paid_mxn,
    intercambio: quote.intercambio,
    efectivo: quote.efectivo,
  }
}

export function variantsFromCache(cache: CachePrice | undefined): CardVariantPrice[] {
  const stored = parseStoredVariants(cache?.variants_pricing)
  if (stored?.variants.length) return stored.variants
  if (cache?.tcg_usd != null || cache?.cm_eur != null) {
    return [{ id: 'normal', tcgUsd: cache.tcg_usd, cmEur: cache.cm_eur }]
  }
  return []
}

export function needsPrice(card: BinderCardRow, cache: CachePrice | undefined, variants: CardVariantPrice[]): boolean {
  if (variants.some((item) => item.id === card.variant && (item.tcgUsd != null || item.cmEur != null))) return false
  if (card.variant === 'normal' && (cache?.tcg_usd != null || cache?.cm_eur != null)) return false
  return true
}

async function mapPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let index = 0
  async function worker() {
    while (index < items.length) {
      const current = index
      index += 1
      const item = items[current]
      if (item !== undefined) await task(item)
    }
  }
  const workers = Math.min(limit, items.length)
  if (workers === 0) return
  await Promise.all(Array.from({ length: workers }, () => worker()))
}

export function priceBinderCards(cards: BinderCardRow[], state: BinderQuoteState): PricedBinderLine[] {
  return cards.map((card) =>
    lineFrom(card, state.cache.get(card.card_id), state.identities.get(card.card_id), state.variants.get(card.card_id), state.fx),
  )
}

export async function loadBinderQuoteState(cardIds: string[]): Promise<BinderQuoteState> {
  const unique = [...new Set(cardIds.filter(Boolean))]
  const fx = await getFxRates().catch(() => FALLBACK_FX)
  if (unique.length === 0) {
    return { cache: new Map(), identities: new Map(), variants: new Map(), fx }
  }
  let cache = await loadPriceCache(unique)
  const hydrated = await hydrateBinderCatalog(unique)
  if (hydrated.size > 0) cache = await loadPriceCache(unique)
  const identities = new Map<string, CatalogIdentity>()
  const variants = new Map<string, CardVariantPrice[]>()
  for (const cardId of unique) {
    const row = cache.get(cardId)
    const identity = hydrated.get(cardId) ?? identityFromCache(cardId, row)
    if (identity) identities.set(cardId, identity)
    const stored = variantsFromCache(row)
    if (stored.length > 0) variants.set(cardId, stored)
  }
  return { cache, identities, variants, fx }
}

export async function refreshMissingBinderPrices(
  cards: BinderCardRow[],
  state: BinderQuoteState,
  onSet?: (next: BinderQuoteState) => void,
): Promise<BinderQuoteState> {
  const missing = cards.filter((card) =>
    needsPrice(card, state.cache.get(card.card_id), state.variants.get(card.card_id) ?? []),
  )
  if (missing.length === 0) return state

  const bySet = new Map<string, BinderCardRow[]>()
  for (const card of missing) {
    const setId = setIdFromCard(card.card_id)
    const list = bySet.get(setId) ?? []
    list.push(card)
    bySet.set(setId, list)
  }

  let setNames = new Map<string, string>()
  try {
    const series = await listSetSeries()
    setNames = new Map(series.flatMap((serie) => serie.sets.map((set) => [set.id, set.nameEn || set.nameLatam])))
  } catch {
    setNames = new Map()
  }

  let current = state
  for (const [setId, setCards] of bySet) {
    const setCardIds = [...new Set(setCards.map((card) => card.card_id))]
    const refreshedVariants = new Map<string, CardVariantPrice[]>()
    const refreshedCache = new Map<string, CachePrice>()

    try {
      const [{ cards: catalogCards }, quotes] = await Promise.all([
        getSetCards(setId),
        loadSetQuotes(setId, setNames.get(setId) || ''),
      ])
      const catalogById = new Map(catalogCards.map((card) => [card.id, card]))
      for (const cardId of setCardIds) {
        const catalog = catalogById.get(cardId)
        const quote = catalog ? quoteForCard(catalog, quotes) : null
        if (quote?.marketUsd == null) continue
        const row = current.cache.get(cardId)
        refreshedCache.set(cardId, {
          card_id: cardId,
          name_en: row?.name_en || catalog?.nameEn || cardId,
          name_es: row?.name_es ?? catalog?.name ?? null,
          set_name: row?.set_name ?? null,
          local_id: row?.local_id ?? catalog?.localId ?? null,
          rarity: quote.rarity || row?.rarity || null,
          image_url: row?.image_url ?? null,
          tcg_usd: quote.marketUsd,
          cm_eur: row?.cm_eur ?? null,
          variants_pricing: row?.variants_pricing ?? null,
          updated_at: row?.updated_at ?? null,
        })
        const existing = current.variants.get(cardId) ?? []
        if (!refreshedVariants.has(cardId) && existing.length === 0) {
          refreshedVariants.set(cardId, [{ id: 'normal', tcgUsd: quote.marketUsd, cmEur: null }])
        }
      }
    } catch {
      // Si el grupo de la expansión no responde, se intenta el precio por carta de ese set.
    }

    const stillMissing = setCards.filter((card) => {
      const priced = refreshedVariants.get(card.card_id) ?? current.variants.get(card.card_id) ?? []
      return needsPrice(card, refreshedCache.get(card.card_id) ?? current.cache.get(card.card_id), priced)
    })
    await mapPool([...new Set(stillMissing.map((card) => card.card_id))], 4, async (cardId) => {
      const prices = await getCardVariantPrices(cardId)
      if (prices.length > 0) refreshedVariants.set(cardId, prices)
    })

    if (refreshedCache.size === 0 && refreshedVariants.size === 0) continue
    const nextCache = new Map(current.cache)
    const nextVariants = new Map(current.variants)
    for (const [cardId, row] of refreshedCache) nextCache.set(cardId, row)
    for (const [cardId, prices] of refreshedVariants) nextVariants.set(cardId, prices)
    current = { ...current, cache: nextCache, variants: nextVariants }
    onSet?.(current)
  }
  return current
}
