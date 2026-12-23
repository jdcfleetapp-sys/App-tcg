import { nameWithVariant } from '../../services/cardVariants'
import { whatsappHref } from '../../lib/whatsapp'
import type { MarketListing } from '../../services/market'

/** `NM`, `PSA 10` o, en sellado, null. */
export function listingGrade(listing: MarketListing): string | null {
  if (listing.isGraded) return [listing.gradingCompany, listing.grade].filter(Boolean).join(' ')
  return listing.condition
}

/** Con link de compra lleva a la tienda; sin link, abre WhatsApp con el mensaje escrito. */
export function listingAction(listing: MarketListing): { label: string; href: string } | null {
  if (listing.purchaseUrl) {
    return /^https?:\/\//i.test(listing.purchaseUrl) ? { label: 'Ir al enlace ↗', href: listing.purchaseUrl } : null
  }
  const detail = [listing.language, listingGrade(listing)].filter(Boolean).join(' / ')
  const price = listing.priceMxn == null ? '' : ` en MX$ ${listing.priceMxn.toLocaleString('es-MX')}`
  const href = whatsappHref(
    listing.contactWhatsapp,
    `Hola ${listing.storeName}, vi tu publicación en Kardexia: ${nameWithVariant(listing.title, listing.variant)} (${detail})${price}. ¿Sigue disponible?`,
  )
  return href ? { label: 'Contactar por WhatsApp', href } : null
}
