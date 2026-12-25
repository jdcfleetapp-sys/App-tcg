import type { CardLanguage } from '../../engine/priceEngine'
import type { BinderCardRow } from '../../services/binders'
import { preferredVariant, resolveVariantId, type CardVariantPrice } from '../../services/cardVariants'
import type { FxRates } from '../../services/fx'
import { sheetVariants } from '../../services/setMarket'
import { quoteForCard, type SetCard, type SetQuote } from '../../services/sets'
import { quoteVariant } from '../../services/variantPrices'
import type { SheetFacts } from './setPrices'

/** Una casilla de la expansión: la carta en vista base, o una de sus variantes en Master Set. */
export type SetEntry = {
  key: string
  card: SetCard
  /** Variante del precio. Null si la fuente no detalla los acabados de esta carta. */
  variantId: string | null
  variants: CardVariantPrice[]
  rarity: string
  priceMxn: number | null
  /** Precio de cada acabado, en el orden de `variants`. */
  variantPrices: (number | null)[]
}

/** `facts` trae Cardmarket y lo guardado de cada carta: con ellos cada precio es el mismo que abre la ficha. */
export function buildSetEntries(
  cards: SetCard[],
  quotes: SetQuote[],
  masterSet: boolean,
  language: CardLanguage,
  fx: FxRates,
  facts: Map<string, SheetFacts> = new Map(),
): SetEntry[] {
  return cards.flatMap((card) => {
    const quote = quoteForCard(card, quotes)
    const known = facts.get(card.id)
    const priced = known?.current ? known.variants : sheetVariants(quote, known?.variants ?? [])
    // Sin detalle de acabados en la fuente, la carta sigue siendo una sola casilla.
    const variants = known?.current || quote?.variants?.length ? priced : []
    const rarity = quote?.rarity || known?.rarity || ''
    const price = (variant: CardVariantPrice | null) =>
      quoteVariant(variant, { rarity: known?.rarity || rarity, condition: 'NM', language, fx }).intercambio
    const variantPrices = variants.map(price)
    if (masterSet && variants.length > 0) {
      return variants.map((variant, index) => ({
        key: `${card.id}|${variant.id}`,
        card,
        variantId: variant.id,
        variants,
        rarity,
        priceMxn: variantPrices[index],
        variantPrices,
      }))
    }
    const variantId = preferredVariant(variants)?.id ?? null
    return [{ key: card.id, card, variantId, variants, rarity, priceMxn: price(preferredVariant(priced)), variantPrices }]
  })
}

/** Filas de la carpeta que son de esta variante. Las viejas en `normal` cuentan para la base. */
export function rowsOfVariant(rows: BinderCardRow[], entry: SetEntry): BinderCardRow[] {
  if (entry.variantId == null) return rows
  return rows.filter((row) => resolveVariantId(row.variant, entry.variants) === entry.variantId)
}
