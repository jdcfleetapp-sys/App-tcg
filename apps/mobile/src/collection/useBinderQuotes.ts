import type { CatalogIdentity } from '@kardexia/shared/collection/binderCatalog'
import { FALLBACK_FX, priceBinderCards, sumBinderLines, type PricedBinderLine } from '@kardexia/shared/collection/binderPricing'
import { loadBinderQuotes, portfolioKey } from '@kardexia/shared/collection/binderQuotes'
import type { BinderCardRow, CachePrice } from '@kardexia/shared/collection/binders'
import type { CardVariantPrice } from '@kardexia/shared/pricing/cardVariants'
import type { FxRates } from '@kardexia/shared/pricing/fx'
import type { PortfolioSeries } from '@kardexia/shared/pricing/priceChange'
import { loadPortfolioSeries } from '@kardexia/shared/pricing/priceHistory'
import { useEffect, useMemo, useRef, useState } from 'react'

type Quotes = { cache: Map<string, CachePrice>; identities: Map<string, CatalogIdentity>; variants: Map<string, CardVariantPrice[]>; fx: FxRates }

const NO_QUOTES: Quotes = { cache: new Map(), identities: new Map(), variants: new Map(), fx: FALLBACK_FX }
const quotesByIds = new Map<string, Quotes>()

/** Precio de cada fila de la carpeta, igual que en la web. */
export function useBinderQuotes(cards: BinderCardRow[]) {
  const ids = useMemo(() => [...new Set(cards.map((card) => card.card_id))].sort().join('\n'), [cards])
  const [quotes, setQuotes] = useState<{ key: string; value: Quotes } | null>(() => {
    const cached = ids ? quotesByIds.get(ids) : undefined
    return cached ? { key: ids, value: cached } : null
  })
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const variantKey = cards.map((card) => `${card.card_id}:${card.variant}`).join('|')
  const cardsRef = useRef(cards)
  useEffect(() => {
    cardsRef.current = cards
  })

  useEffect(() => {
    if (!ids) return
    let active = true
    loadBinderQuotes(
      ids.split('\n'),
      () => cardsRef.current,
      {
        onState: (value) => {
          quotesByIds.set(ids, value)
          setQuotes({ key: ids, value })
          setError(null)
        },
        onRefreshing: (next) => setRefreshing(next),
      },
      () => active,
    ).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'No pude cargar los precios.')
    })
    return () => {
      active = false
    }
  }, [ids, variantKey])

  // Con otras cartas se siguen viendo los precios ya leídos mientras llegan los nuevos.
  const value = quotes?.value ?? NO_QUOTES
  const lines = useMemo(() => priceBinderCards(cards, value), [cards, value])
  const totals = useMemo(() => sumBinderLines(lines), [lines])
  const loading = Boolean(ids) && (quotes == null || (quotes.key !== ids && cards.some((card) => !value.cache.has(card.card_id) && !value.identities.has(card.card_id))))
  return { lines, totals, loading, refreshing: refreshing && Boolean(ids), error, fx: value.fx, variants: value.variants }
}

/** Series de precio guardadas de la cartera, para `EVOLUCIÓN DEL PORTAFOLIO`. */
export function useBinderHistory(lines: PricedBinderLine[]) {
  const [loaded, setLoaded] = useState<{ key: string; series: PortfolioSeries[]; failed: boolean } | null>(null)
  const key = portfolioKey(lines)
  const linesRef = useRef(lines)
  useEffect(() => {
    linesRef.current = lines
  })

  useEffect(() => {
    if (!key) return
    let active = true
    loadPortfolioSeries(
      linesRef.current.map((line) => ({ cardId: line.cardId, variant: line.variant, language: line.language, quantity: line.quantity })),
    )
      .then((series) => {
        if (active) setLoaded({ key, series, failed: false })
      })
      .catch(() => {
        if (active) setLoaded({ key, series: [], failed: true })
      })
    return () => {
      active = false
    }
  }, [key])

  if (!key) return { series: [] as PortfolioSeries[], status: 'ready' as const }
  if (!loaded || loaded.key !== key) return { series: loaded?.series ?? null, status: 'loading' as const }
  return { series: loaded.series, status: loaded.failed ? ('error' as const) : ('ready' as const) }
}
