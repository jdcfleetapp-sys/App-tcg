import { useEffect, useState } from 'react'
import { calculateCardPrices, type CardCondition, type CardLanguage, type PriceQuote } from '../engine/priceEngine'
import type { CardVariantPrice } from './cardVariants'
import type { FxRates } from './fx'
import { getCardDetail } from './tcgdex'

export type CardVariants = { variants: CardVariantPrice[]; rarity: string }

/** Precio de una variante concreta. Sin datos propios devuelve todo en null. */
export function quoteVariant(
  variant: CardVariantPrice | null,
  input: { rarity: string; condition: CardCondition; language: CardLanguage; fx: Pick<FxRates, 'usdToMxn' | 'eurToMxn'> },
): PriceQuote {
  return calculateCardPrices({
    tcgUsd: variant?.tcgUsd ?? null,
    marketUsd: variant?.tcgUsd ?? null,
    cmEur: variant?.cmEur ?? null,
    usdToMxn: input.fx.usdToMxn,
    eurToMxn: input.fx.eurToMxn,
    rarity: input.rarity,
    condition: input.condition,
    language: input.language,
  })
}

/** Variantes reales de una carta. `null` mientras carga o si la fuente no respondió. */
export function useCardVariants(cardId: string | null): CardVariants | null {
  const [loaded, setLoaded] = useState<(CardVariants & { cardId: string }) | null>(null)

  useEffect(() => {
    if (!cardId) return
    let active = true
    void getCardDetail(cardId)
      .then((detail) => {
        if (active) setLoaded({ cardId, variants: detail.variants, rarity: detail.rarity })
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [cardId])

  return loaded && loaded.cardId === cardId ? loaded : null
}
