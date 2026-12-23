import { useEffect, useMemo, useRef, useState } from 'react'
import { getFxRates, type FxRates } from '../../services/fx'
import type { CardVariantPrice } from '../../services/cardVariants'
import { requestPriceRefresh } from '../../services/refreshPrices'
import { type BinderCardRow, type CachePrice } from '../../services/binders'
import {
  loadPortfolioHistory,
  loadPortfolioMonthChange,
  type PortfolioMonthChange,
  type PriceHistoryPoint,
} from '../../services/priceHistory'
import type { CatalogIdentity } from './binderCatalog'
import {
  FALLBACK_FX,
  isStalePrice,
  loadBinderQuoteState,
  needsPrice,
  priceBinderCards,
  refreshMissingBinderPrices,
  sumBinderLines,
  type BinderQuoteState,
  type BinderTotals,
  type PricedBinderLine,
} from './binderPricing'

export type { BinderTotals, PricedBinderLine }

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
        const state = await loadBinderQuoteState(cardIds)
        if (!active) return
        setCache(state.cache)
        setIdentities(state.identities)
        setVariants(state.variants)
        setFx(state.fx)
        setLoading(false)
        requestPriceRefresh(cardIds.filter((id) => isStalePrice(state.cache.get(id))))

        const missing = cardsRef.current.some((card) =>
          needsPrice(card, state.cache.get(card.card_id), state.variants.get(card.card_id) ?? []),
        )
        if (!missing) return

        setRefreshing(true)
        await refreshMissingBinderPrices(cardsRef.current, state, (next: BinderQuoteState) => {
          if (!active) return
          setCache(next.cache)
          setVariants(next.variants)
        })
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
    () => priceBinderCards(cards, { cache, identities, variants, fx }),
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
