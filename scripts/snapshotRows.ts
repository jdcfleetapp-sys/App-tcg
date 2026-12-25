/** Filas del historial diario de una carta. Sin red ni base, para poder probarlo. */
import { calculateCardPrices } from '../src/engine/priceEngine'
import { mergeMarketPrices, parseStoredVariants, preferredVariant, type CardVariantPrice } from '../src/services/cardVariants'

export type HistoryRow = {
  card_id: string
  variant: string
  base_en_mxn: number
  latam_mxn: number
  recorded_at: string
}

const NORMAL_PREFERENCE = ['normal', 'unlimited', 'holofoil', 'unlimitedHolofoil', 'shadowlessHolofoil', 'reverse-holofoil']

/** EUR guardado de cada variante. El suelto (`cm_eur`) es de la variante base y no se reparte a las demás. */
export function storedEuropean(pricing: unknown, cmEur: number | null): CardVariantPrice[] {
  const variants = parseStoredVariants(pricing)?.variants ?? []
  if (cmEur == null || variants.some((variant) => variant.cmEur != null)) return variants
  if (variants.length === 0) return [{ id: 'normal', tcgUsd: null, cmEur }]
  const base = preferredVariant(variants)
  return variants.map((variant) => (variant === base ? { ...variant, cmEur } : variant))
}

/**
 * Une el USD del día con el EUR propio de cada variante, igual que la ficha. Una variante sin EUR propio calcula
 * su ES-LATAM solo con el USD.
 */
export function historyRows(
  card: { cardId: string; rarity: string },
  market: { key: string; marketUsd: number | null }[],
  european: CardVariantPrice[],
  fx: { usdToMxn: number; eurToMxn: number },
  recordedAt: string,
): HistoryRow[] {
  const merged = mergeMarketPrices(
    market.map((variant) => ({ id: variant.key, tcgUsd: variant.marketUsd })),
    european,
  )
  const rows = merged.flatMap((variant): HistoryRow[] => {
    if (variant.tcgUsd == null) return []
    const { baseEnMxn, latamMxn } = calculateCardPrices({
      tcgUsd: variant.tcgUsd,
      cmEur: variant.cmEur,
      usdToMxn: fx.usdToMxn,
      eurToMxn: fx.eurToMxn,
      rarity: card.rarity,
      condition: 'NM',
      language: 'EN',
    })
    if (baseEnMxn == null || latamMxn == null) return []
    return [{ card_id: card.cardId, variant: variant.id, base_en_mxn: baseEnMxn, latam_mxn: latamMxn, recorded_at: recordedAt }]
  })
  const normal = NORMAL_PREFERENCE.map((id) => rows.find((row) => row.variant === id)).find((row) => row != null) ?? rows[0]
  return normal && normal.variant !== 'normal' ? [...rows, { ...normal, variant: 'normal' }] : rows
}
