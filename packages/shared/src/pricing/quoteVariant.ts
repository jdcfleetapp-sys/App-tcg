import type { CardVariantPrice } from './cardVariants.ts'
import type { FxRates } from './currency.ts'
import { calculateCardPrices, type CardCondition, type CardLanguage, type PriceQuote } from './priceEngine.ts'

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
