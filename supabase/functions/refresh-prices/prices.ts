import { calculateCardPrices } from '../../../src/engine/priceEngine.ts'
import { needsMarketArt } from '../../../src/lib/cardIdentity.ts'
import {
  mergeMarketPrices,
  parseStoredVariants,
  preferredVariant,
  variantLabel,
  type CardVariantPrice,
} from '../../../src/services/cardVariants.ts'
import { cardImageFromTcgcsv, quoteForCard, type SetQuote, type TcgcsvCardImages } from '../../../src/services/setMarket.ts'
import type { SourceCard } from '../_shared/cardSource.ts'

export const PRICE_TTL_MS = 24 * 60 * 60 * 1000

export type Fx = { usdToMxn: number; eurToMxn: number }

export type StoredPrice = {
  card_id: string
  image_url: string | null
  tcg_usd: number | string | null
  cm_eur: number | string | null
  variants_pricing: unknown
  updated_at: string
}

export type PriceRow = {
  card_id: string
  name_en: string
  name_es: string | null
  set_name: string
  local_id: string
  rarity: string | null
  image_url: string | null
  tcg_usd: number | null
  cm_eur: number | null
  base_en_mxn: number | null
  latam_mxn: number | null
  confidence: string | null
  variants_pricing: unknown
  updated_at: string
}

/** Ya la calculó alguien hoy. Una fila sin variantes es solo catálogo y todavía necesita precio. */
export function isFreshPrice(row: StoredPrice | undefined, now: number): boolean {
  if (!row || !parseStoredVariants(row.variants_pricing)) return false
  const age = now - Date.parse(row.updated_at)
  return Number.isFinite(age) && age < PRICE_TTL_MS
}

function marketCard(card: SourceCard) {
  return { localId: card.localId, name: card.nameEn, nameEn: card.nameEn, numberLabel: card.localId }
}

/** Precios de TCGCSV con los EUR de TCGdex. null si TCGCSV no conoce la carta. */
function marketVariants(card: SourceCard, quotes: SetQuote[]): CardVariantPrice[] | null {
  const match = quoteForCard(marketCard(card), quotes)
  if (match?.variants?.length) return mergeMarketPrices(match.variants, card.variants)
  // Un precio sin acabado solo sirve cuando la carta tiene una única variante.
  if (match?.marketUsd == null || card.variants.length > 1) return null
  return mergeMarketPrices([{ id: card.variants[0]?.id ?? 'normal', tcgUsd: match.marketUsd }], card.variants)
}

export function needsMarketImage(card: SourceCard): boolean {
  return needsMarketArt(card.setId, card.localId, card.imageUrl)
}

/**
 * Fila completa del caché. null si las fuentes ya no dan precio y la fila guardada sí tiene uno:
 * se conserva el último conocido en lugar de vaciarlo.
 */
export function priceRow(
  card: SourceCard,
  quotes: SetQuote[],
  images: TcgcsvCardImages,
  stored: StoredPrice | undefined,
  fx: Fx,
  now: Date,
): PriceRow | null {
  const market = marketVariants(card, quotes)
  const variants = market ?? card.variants
  const source = market ? 'tcgcsv' : 'tcgdex'
  const base = preferredVariant(variants)
  const priced = base?.tcgUsd != null || base?.cmEur != null
  if (!priced && stored && (stored.tcg_usd != null || stored.cm_eur != null)) return null

  const quote = (variant: CardVariantPrice | null) =>
    calculateCardPrices({
      tcgUsd: variant?.tcgUsd ?? null,
      cmEur: variant?.cmEur ?? null,
      usdToMxn: fx.usdToMxn,
      eurToMxn: fx.eurToMxn,
      rarity: card.rarity,
      condition: 'NM',
      language: 'ES-LATAM',
    })
  const main = quote(base)
  const marketImage = needsMarketImage(card) ? cardImageFromTcgcsv(marketCard(card), images) : null
  // La foto de TCGdex de 30th-c es de otra carta: mejor ninguna.
  const ownImage = card.setId === '30th-c' ? null : card.imageUrl

  return {
    card_id: card.cardId,
    name_en: card.nameEn,
    name_es: card.nameEs,
    set_name: card.setName,
    local_id: card.localId,
    rarity: card.rarity || null,
    image_url: marketImage ?? ownImage ?? stored?.image_url ?? null,
    tcg_usd: base?.tcgUsd ?? null,
    cm_eur: base?.cmEur ?? null,
    base_en_mxn: main.baseEnMxn,
    latam_mxn: main.latamMxn,
    confidence: main.confidence,
    variants_pricing: {
      source,
      declared: card.declared,
      variants: Object.fromEntries(
        variants.map((variant) => [
          variant.id,
          { label: variantLabel(variant.id), tcgUsd: variant.tcgUsd, cmEur: variant.cmEur, ...levels(quote(variant)) },
        ]),
      ),
    },
    updated_at: now.toISOString(),
  }
}

function levels({ baseEnMxn, latamMxn, intercambio, efectivo, tienda }: ReturnType<typeof calculateCardPrices>) {
  return { baseEnMxn, latamMxn, intercambio, efectivo, tienda }
}
