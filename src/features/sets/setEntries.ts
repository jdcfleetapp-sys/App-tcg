import type { CardLanguage } from '../../engine/priceEngine'
import type { BinderCardRow } from '../../services/binders'
import { resolveVariantId, type CardVariantPrice } from '../../services/cardVariants'
import type { FxRates } from '../../services/fx'
import { baseQuote, quoteForCard, type SetCard, type SetQuote } from '../../services/sets'
import { quoteVariant } from '../../services/variantPrices'

/** Una casilla de la expansión: la carta en vista base, o una de sus variantes en Master Set. */
export type SetEntry = {
  key: string
  card: SetCard
  /** Variante del precio. Null si la fuente no detalla los acabados de esta carta. */
  variantId: string | null
  variants: CardVariantPrice[]
  rarity: string
  priceMxn: number | null
}

export function buildSetEntries(
  cards: SetCard[],
  quotes: SetQuote[],
  masterSet: boolean,
  language: CardLanguage,
  fx: FxRates,
): SetEntry[] {
  return cards.flatMap((card) => {
    const quote = quoteForCard(card, quotes)
    const variants = quote?.variants ?? []
    const rarity = quote?.rarity ?? ''
    const price = (tcgUsd: number | null) =>
      quoteVariant({ id: '', tcgUsd, cmEur: null }, { rarity, condition: 'NM', language, fx }).intercambio
    if (masterSet && variants.length > 0) {
      return variants.map((variant) => ({
        key: `${card.id}|${variant.id}`,
        card,
        variantId: variant.id,
        variants,
        rarity,
        priceMxn: price(variant.tcgUsd),
      }))
    }
    const base = baseQuote(quote)
    return [{ key: card.id, card, variantId: base.variantId, variants, rarity, priceMxn: price(base.tcgUsd) }]
  })
}

/** Filas de la carpeta que son de esta variante. Las viejas en `normal` cuentan para la base. */
export function rowsOfVariant(rows: BinderCardRow[], entry: SetEntry): BinderCardRow[] {
  if (entry.variantId == null) return rows
  return rows.filter((row) => resolveVariantId(row.variant, entry.variants) === entry.variantId)
}
