import { isPromoSet, printedNumber } from './collectorNumber.ts'
import type { CachedQuote } from '../pricing/priceHistory.ts'
import type { CardHit } from '../types/cards.ts'
import { setIdFromCard, type FeaturedCard } from './sets.ts'

/** Sin repetidas y solo con foto servida por https. */
export function uniqueFeatured(rows: FeaturedCard[]): FeaturedCard[] {
  const seen = new Set<string>()
  return rows.filter((card) => {
    if (seen.has(card.id)) return false
    if (!card.imageUrl?.startsWith('https://') && !card.imageFallbackUrl?.startsWith('https://')) return false
    seen.add(card.id)
    return true
  })
}

/** Una carta que redondea a 0 no es destacada: es ruido de la fuente. Sin precio todavía sí se queda. */
export function withoutZeroPrice<T extends { priceMxn: number | null }>(rows: T[]): T[] {
  return rows.filter((card) => card.priceMxn == null || Math.round(card.priceMxn) > 0)
}

/** Las cartas que vienen de la caché de precios no traen denominador: se completa con el total oficial. */
export function featuredNumber(card: Pick<FeaturedCard, 'id' | 'localId' | 'numberLabel'>, officialTotals: Map<string, number | null | undefined>): string {
  const setId = setIdFromCard(card.id)
  if (isPromoSet(setId)) return printedNumber(card.localId, null, setId)
  const total = card.id.startsWith('ja:') ? null : officialTotals.get(setId)
  return total && !card.numberLabel.includes('/') ? printedNumber(card.localId, total, setId) : card.numberLabel
}

/** Destacada como resultado de búsqueda, para cotizarla contra su expansión. */
export function featuredHit(card: FeaturedCard): CardHit {
  return {
    id: card.id,
    name: card.name,
    nameEn: card.nameEn || card.name,
    nameEs: card.name,
    localId: card.localId,
    numberLabel: card.numberLabel,
    setId: setIdFromCard(card.id),
    setName: card.setName,
    setNameEs: card.setName,
    // `loadSearchQuotes` busca el nombre en inglés: aquí puede venir en español.
    setNameEn: null,
    imageUrl: card.imageUrl,
    imageFallbackUrl: card.imageFallbackUrl,
    imageEs: card.imageUrl,
    imageEn: card.imageFallbackUrl,
  }
}

/** Pone el precio recién leído; si no cambió nada, devuelve la misma carta. */
export function repriceFeatured(cards: FeaturedCard[], quotes: Map<string, CachedQuote>): FeaturedCard[] {
  return cards.map((card) => {
    const quote = quotes.get(card.id)
    if (quote?.priceMxn == null) return card
    const variantId = quote.variantId ?? card.variantId
    return quote.priceMxn === card.priceMxn && variantId === card.variantId ? card : { ...card, priceMxn: quote.priceMxn, variantId }
  })
}

/** Expansión de la carta por su id (`sv3-25`, `ja:sv3-25`). */
export function featuredSetId(cardId: string): string | undefined {
  return cardId.startsWith('ja:')
    ? cardId.slice(3, Math.max(3, cardId.lastIndexOf('-'))) || undefined
    : cardId.slice(0, Math.max(0, cardId.lastIndexOf('-'))) || undefined
}
