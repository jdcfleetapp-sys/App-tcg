import { formatPortfolioAmount, FX_FALLBACK } from '../../lib/currency'
import { nameWithVariant } from '../../services/cardVariants'
import { matchesSearch } from '../../lib/searchText'
import { whatsappHref } from '../../lib/whatsapp'
import type { ListingEvent } from '../../services/listingStats'
import type { MarketListing } from '../../services/market'

/** `NM`, `PSA 10` o, en sellado, null. */
export function listingGrade(listing: MarketListing): string | null {
  if (listing.isGraded) return [listing.gradingCompany, listing.grade].filter(Boolean).join(' ')
  return listing.condition
}

/** `extra` suma textos propios de cada pantalla, como el nombre de la tienda en Mercado. */
export function listingMatches(listing: MarketListing, query: string, ...extra: string[]): boolean {
  return matchesSearch(query, listing.language, [
    listing.title,
    listing.setName,
    listing.localId,
    listing.sealedType,
    listing.description,
    listingGrade(listing),
    ...extra,
  ])
}

/** Con link de compra lleva a la tienda; sin link, abre WhatsApp con el mensaje escrito. */
export function listingAction(listing: MarketListing): { label: string; href: string; event: ListingEvent } | null {
  if (listing.purchaseUrl) {
    return /^https?:\/\//i.test(listing.purchaseUrl)
      ? { label: /amazon\./i.test(listing.purchaseUrl) ? 'Ver en Amazon ↗' : 'Ir al enlace ↗', href: listing.purchaseUrl, event: 'link' }
      : null
  }
  const detail = [listing.language, listingGrade(listing)].filter(Boolean).join(' / ')
  const price = listing.priceMxn == null ? '' : ` en ${formatPortfolioAmount(listing.priceMxn, 'MXN', FX_FALLBACK)}`
  const href = whatsappHref(
    listing.contactWhatsapp,
    `Hola ${listing.storeName}, vi tu publicación en Kardexia: ${nameWithVariant(listing.title, listing.variant)} (${detail})${price}. ¿Sigue disponible?`,
  )
  return href ? { label: 'Pedir por WhatsApp', href, event: 'whatsapp' } : null
}
