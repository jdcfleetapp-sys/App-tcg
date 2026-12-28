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

/** Una carta que se mostraría en cero no es destacada: es ruido de la fuente. Sin precio todavía sí se queda. */
export function withoutZeroPrice<T extends { priceMxn: number | null }>(rows: T[]): T[] {
  return rows.filter((card) => card.priceMxn == null || card.priceMxn >= 0.005)
}

/** Las cartas que vienen de la caché de precios no traen denominador: se completa con el total oficial. */
export function featuredNumber(card: Pick<FeaturedCard, 'id' | 'localId' | 'numberLabel'>, officialTotals: Map<string, number | null | undefined>): string {
  const setId = setIdFromCard(card.id)
  if (isPromoSet(setId)) return printedNumber(card.localId, null, setId)
  const total = card.id.startsWith('ja:') ? null : officialTotals.get(setId)
  return total && !card.numberLabel.includes('/') ? printedNumber(card.localId, total, setId) : card.numberLabel
}

function assetLang(url: string | null | undefined): 'en' | 'es' | null {
  if (!url) return null
  if (/assets\.tcgdex\.net\/en\//i.test(url)) return 'en'
  if (/assets\.tcgdex\.net\/(?:es-mx|es)\//i.test(url)) return 'es'
  return null
}

function swapAssetLang(url: string, lang: 'en' | 'es'): string {
  return url.replace(/:\/\/assets\.tcgdex\.net\/(?:es-mx|es|en|ja)\//, `://assets.tcgdex.net/${lang}/`)
}

/** Separa el arte ES y EN aunque la caché solo haya guardado una URL. */
export function featuredArt(card: Pick<FeaturedCard, 'imageUrl' | 'imageFallbackUrl'>): { imageEs: string | null; imageEn: string | null } {
  const primary = card.imageUrl
  const fallback = card.imageFallbackUrl
  const imageEs =
    assetLang(primary) === 'es' ? primary : assetLang(fallback) === 'es' ? fallback : primary ? swapAssetLang(primary, 'es') : null
  const imageEn =
    assetLang(primary) === 'en' ? primary : assetLang(fallback) === 'en' ? fallback : primary ? swapAssetLang(primary, 'en') : null
  return { imageEs, imageEn }
}

/** Destacada como resultado de búsqueda, para cotizarla contra su expansión. */
export function featuredHit(card: FeaturedCard): CardHit {
  const art = featuredArt(card)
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
    imageEs: art.imageEs,
    imageEn: art.imageEn,
  }
}

/** Pone el precio recién leído; si no cambió nada, devuelve la misma carta. */
export function repriceFeatured(cards: FeaturedCard[], quotes: Map<string, CachedQuote>): FeaturedCard[] {
  return cards.map((card) => {
    const quote = quotes.get(card.id)
    if (quote?.priceMxn == null) return card
    const variantId = quote.variantId ?? card.variantId
    const priceReady = card.priceReady || quote.current
    if (quote.priceMxn === card.priceMxn && variantId === card.variantId && priceReady === card.priceReady) return card
    return { ...card, priceMxn: quote.priceMxn, variantId, ...(priceReady ? { priceReady } : {}) }
  })
}

/** Esas cartas ya terminaron de cotizarse: su precio se muestra aunque la fuente no haya respondido. */
export function settleFeatured(cards: FeaturedCard[], ids: ReadonlySet<string>): FeaturedCard[] {
  return cards.map((card) => (ids.has(card.id) && !card.priceReady ? { ...card, priceReady: true } : card))
}

/** Expansión de la carta por su id (`sv3-25`, `ja:sv3-25`). */
export function featuredSetId(cardId: string): string | undefined {
  return cardId.startsWith('ja:')
    ? cardId.slice(3, Math.max(3, cardId.lastIndexOf('-'))) || undefined
    : cardId.slice(0, Math.max(0, cardId.lastIndexOf('-'))) || undefined
}
