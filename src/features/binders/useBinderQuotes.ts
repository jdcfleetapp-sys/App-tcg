import { useEffect, useMemo, useRef, useState } from 'react'
import {
  calculateCardPrices,
  type CardCondition,
  type CardLanguage,
} from '../../engine/priceEngine'
import { getFxRates, type FxRates } from '../../services/fx'
import { parseStoredVariants, type CardVariantPrice } from '../../services/cardVariants'
import { getCardVariantPrices } from '../../services/tcgdex'
import { loadPriceCache, type BinderCardRow, type CachePrice } from '../../services/binders'
import {
  loadPortfolioHistory,
  loadPortfolioMonthChange,
  type PortfolioMonthChange,
  type PriceHistoryPoint,
} from '../../services/priceHistory'
import { getSetCards, listSetSeries, loadSetQuotes, quoteForCard, setIdFromCard } from '../../services/sets'
import {
  hydrateBinderCatalog,
  identityFromCache,
  isRawCardLabel,
  localIdFromCardId,
  type CatalogIdentity,
} from './binderCatalog'

const FALLBACK_FX: FxRates = { usdToMxn: 20, eurToMxn: 21.5, source: 'fallback' }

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

function displayName(cardId: string, language: CardLanguage, cache: CachePrice | undefined, identity: CatalogIdentity | undefined): string {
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

function lineFrom(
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

function variantsFromCache(cache: CachePrice | undefined): CardVariantPrice[] {
  const stored = parseStoredVariants(cache?.variants_pricing)
  if (stored?.variants.length) return stored.variants
  if (cache?.tcg_usd != null || cache?.cm_eur != null) {
    return [{ id: 'normal', tcgUsd: cache.tcg_usd, cmEur: cache.cm_eur }]
  }
  return []
}

function needsPrice(card: BinderCardRow, cache: CachePrice | undefined, variants: CardVariantPrice[]): boolean {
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

export function useBinderQuotes(cards: BinderCardRow[]) {
  const [fx, setFx] = useState<FxRates>(FALLBACK_FX)
  const [cache, setCache] = useState<Map<string, CachePrice>>(new Map())
  const [identities, setIdentities] = useState<Map<string, CatalogIdentity>>(new Map())
  const [variants, setVariants] = useState<Map<string, CardVariantPrice[]>>(new Map())
  const [loading, setLoading] = useState(cards.length > 0)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ids = cards.map((card) => card.card_id).join('\n')
  const variantKey = cards.map((card) => `${card.card_id}:${card.variant}`).join('|')
  const cardsRef = useRef(cards)
  cardsRef.current = cards

  useEffect(() => {
    let active = true
    void getFxRates().then((rates) => {
      if (active) setFx(rates)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    const cardIds = ids ? [...new Set(ids.split('\n'))] : []
    if (cardIds.length === 0) {
      setCache(new Map())
      setIdentities(new Map())
      setVariants(new Map())
      setLoading(false)
      setRefreshing(false)
      setError(null)
      return
    }

    setLoading(true)
    setRefreshing(false)
    setError(null)

    void (async () => {
      try {
        let rows = await loadPriceCache(cardIds)
        if (!active) return
        const hydrated = await hydrateBinderCatalog(cardIds)
        if (!active) return
        if (hydrated.size > 0) rows = await loadPriceCache(cardIds)
        if (!active) return

        const nextIdentities = new Map<string, CatalogIdentity>()
        const nextVariants = new Map<string, CardVariantPrice[]>()
        for (const cardId of cardIds) {
          const row = rows.get(cardId)
          const identity = hydrated.get(cardId) ?? identityFromCache(cardId, row)
          if (identity) nextIdentities.set(cardId, identity)
          const stored = variantsFromCache(row)
          if (stored.length > 0) nextVariants.set(cardId, stored)
        }
        setCache(rows)
        setIdentities(nextIdentities)
        setVariants(nextVariants)
        setLoading(false)

        const missing = cardsRef.current.filter((card) =>
          needsPrice(card, rows.get(card.card_id), nextVariants.get(card.card_id) ?? []),
        )
        if (missing.length === 0) return

        setRefreshing(true)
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

        for (const [setId, setCards] of bySet) {
          if (!active) return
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
              const current = rows.get(cardId)
              refreshedCache.set(cardId, {
                card_id: cardId,
                name_en: current?.name_en || catalog?.nameEn || cardId,
                name_es: current?.name_es ?? catalog?.name ?? null,
                set_name: current?.set_name ?? null,
                local_id: current?.local_id ?? catalog?.localId ?? null,
                rarity: quote.rarity || current?.rarity || null,
                image_url: current?.image_url ?? null,
                tcg_usd: quote.marketUsd,
                cm_eur: current?.cm_eur ?? null,
                variants_pricing: current?.variants_pricing ?? null,
                updated_at: current?.updated_at ?? null,
              })
              if (!refreshedVariants.has(cardId)) {
                refreshedVariants.set(cardId, [{ id: 'normal', tcgUsd: quote.marketUsd, cmEur: null }])
              }
            }
          } catch {
            // Si el grupo de la expansión no responde, se intenta el precio por carta de ese set.
          }

          const stillMissing = setCards.filter((card) => {
            const priced = refreshedVariants.get(card.card_id) ?? nextVariants.get(card.card_id) ?? []
            return needsPrice(card, refreshedCache.get(card.card_id) ?? rows.get(card.card_id), priced)
          })
          await mapPool([...new Set(stillMissing.map((card) => card.card_id))], 4, async (cardId) => {
            const prices = await getCardVariantPrices(cardId)
            if (prices.length > 0) refreshedVariants.set(cardId, prices)
          })

          if (!active) return
          if (refreshedCache.size > 0) {
            setCache((current) => {
              const next = new Map(current)
              for (const [cardId, row] of refreshedCache) next.set(cardId, row)
              return next
            })
          }
          if (refreshedVariants.size > 0) {
            setVariants((current) => {
              const next = new Map(current)
              for (const [cardId, prices] of refreshedVariants) next.set(cardId, prices)
              return next
            })
          }
        }
      } catch (reason: unknown) {
        if (!active) return
        setLoading(false)
        setError(reason instanceof Error ? reason.message : 'No pude cargar los precios.')
      } finally {
        if (active) setRefreshing(false)
      }
    })()

    return () => {
      active = false
    }
  }, [ids, variantKey])

  const lines = useMemo(
    () => cards.map((card) => lineFrom(card, cache.get(card.card_id), identities.get(card.card_id), variants.get(card.card_id), fx)),
    [cards, cache, identities, variants, fx],
  )
  const totals = useMemo(() => sumBinderLines(lines), [lines])
  return { lines, totals, loading, refreshing, error, fx }
}

export function useBinderMonthChange(lines: PricedBinderLine[]) {
  const [change, setChange] = useState<PortfolioMonthChange | null>(null)
  const key = lines.map((line) => `${line.cardId}:${line.variant}:${line.language}:${line.quantity}`).join('|')

  useEffect(() => {
    let active = true
    if (!key) {
      setChange(null)
      return
    }
    void loadPortfolioMonthChange(
      lines.map((line) => ({
        cardId: line.cardId,
        variant: line.variant,
        language: line.language,
        quantity: line.quantity,
      })),
    )
      .then((next) => {
        if (active) setChange(next)
      })
      .catch(() => {
        if (active) setChange(null)
      })
    return () => {
      active = false
    }
  }, [key, lines])

  return change
}

export function useBinderHistory(lines: PricedBinderLine[]) {
  const [points, setPoints] = useState<PriceHistoryPoint[] | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const key = lines.map((line) => `${line.cardId}:${line.variant}:${line.language}:${line.quantity}`).join('|')

  useEffect(() => {
    let active = true
    if (!key) {
      setPoints([])
      setStatus('ready')
      return
    }
    setStatus('loading')
    void loadPortfolioHistory(
      lines.map((line) => ({
        cardId: line.cardId,
        variant: line.variant,
        language: line.language,
        quantity: line.quantity,
      })),
    )
      .then((next) => {
        if (!active) return
        setPoints(next)
        setStatus('ready')
      })
      .catch(() => {
        if (!active) return
        setPoints([])
        setStatus('error')
      })
    return () => {
      active = false
    }
  }, [key, lines])

  return { points, status }
}
