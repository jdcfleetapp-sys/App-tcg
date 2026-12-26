import { useEffect, useState } from 'react'
import type { CardVariantPrice } from './cardVariants'
import { getCardDetail } from './tcgdex'

export { quoteVariant } from '@kardexia/shared/pricing/quoteVariant'

export type CardVariants = { variants: CardVariantPrice[]; rarity: string }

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
