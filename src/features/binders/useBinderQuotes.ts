import { useEffect, useMemo, useState } from 'react'
import {
  calculateCardPrices,
  type CardCondition,
  type CardLanguage,
} from '../../engine/priceEngine'
import { getFxRates, type FxRates } from '../../services/fx'
import { getCardVariantPrices, type CardVariantPrice } from '../../services/tcgdex'
import { loadPriceCache, type BinderCardRow, type CachePrice } from '../../services/binders'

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

function lineFrom(
  card: BinderCardRow,
  cache: CachePrice | undefined,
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
  const name =
    language === 'ES-LATAM'
      ? cache?.name_es || cache?.name_en || card.card_id
      : cache?.name_en || cache?.name_es || card.card_id
  return {
    id: card.id,
    cardId: card.card_id,
    name,
    setName: cache?.set_name ?? '',
    numberLabel: cache?.local_id ?? '',
    imageUrl: cache?.image_url ?? null,
    language,
    condition,
    variant: card.variant,
    quantity: card.quantity,
    pricePaid: card.price_paid_mxn,
    intercambio: quote.intercambio,
    efectivo: quote.efectivo,
  }
}

async function mapPool(items: string[], limit: number, task: (item: string) => Promise<void>) {
  let index = 0
  async function worker() {
    while (index < items.length) {
      const current = index
      index += 1
      const item = items[current]
      if (item) await task(item)
    }
  }
  const workers = Math.min(limit, items.length)
  if (workers === 0) return
  await Promise.all(Array.from({ length: workers }, () => worker()))
}

export function useBinderQuotes(cards: BinderCardRow[]) {
  const [fx, setFx] = useState<FxRates>(FALLBACK_FX)
  const [cache, setCache] = useState<Map<string, CachePrice>>(new Map())
  const [variants, setVariants] = useState<Map<string, CardVariantPrice[]>>(new Map())
  const [loading, setLoading] = useState(cards.length > 0)
  const [error, setError] = useState<string | null>(null)
  const ids = cards.map((card) => card.card_id).join('\n')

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
    const cardIds = ids ? ids.split('\n') : []
    if (cardIds.length === 0) {
      setCache(new Map())
      setVariants(new Map())
      setLoading(false)
      setError(null)
      return
    }
    setLoading(true)
    setError(null)
    void loadPriceCache(cardIds)
      .then((rows) => {
        if (!active) return
        setCache(rows)
        setLoading(false)
      })
      .catch((reason: unknown) => {
        if (!active) return
        setLoading(false)
        setError(reason instanceof Error ? reason.message : 'No pude cargar los precios.')
      })

    void mapPool([...new Set(cardIds)], 4, async (cardId) => {
      const prices = await getCardVariantPrices(cardId)
      if (!active || prices.length === 0) return
      setVariants((current) => {
        const next = new Map(current)
        next.set(cardId, prices)
        return next
      })
    })

    return () => {
      active = false
    }
  }, [ids])

  const lines = useMemo(
    () => cards.map((card) => lineFrom(card, cache.get(card.card_id), variants.get(card.card_id), fx)),
    [cards, cache, variants, fx],
  )
  const totals = useMemo(() => sumBinderLines(lines), [lines])
  return { lines, totals, loading, error }
}
