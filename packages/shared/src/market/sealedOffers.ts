import type { MarketListing } from '../types/market.ts'
import { matchesSearch } from '../text/searchText.ts'
import { inferSealedLanguage } from './sealedLanguage.ts'

export type SealedPriority = 'hot' | 'normal'
export type SealedFulfillment = 'full' | 'official_store' | 'amazon_mx' | 'third_party'

export type SealedProduct = {
  id: string
  setName: string
  productName: string
  productType: string
  language: string
  packsCount: number | null
  msrpMxn: number | null
  bestPriceMxn: number | null
  storeName: string | null
  affiliateUrl: string | null
  imageUrl: string | null
  countryCode: string
  priority: SealedPriority
  inStock: boolean
  updatedAt: string
  sellerBadge: string | null
  fulfillmentType: SealedFulfillment | null
  releaseDate: string | null
  restockedAt: string | null
}

export type SealedOffer = SealedProduct & { listing?: MarketListing }

export type SealedSort = 'per-pack' | 'price-asc' | 'price-desc' | 'recent'

const HOT_RULE = { maxPerPack: 110, restockMaxPerPack: 125, restockHours: 48 } as const

export function pricePerPack(product: Pick<SealedProduct, 'packsCount' | 'bestPriceMxn'>): number | null {
  if (product.packsCount == null || product.packsCount <= 0) return null
  if (product.bestPriceMxn == null || product.bestPriceMxn <= 0) return null
  return product.bestPriceMxn / product.packsCount
}

export function isHotDeal(product: SealedOffer, now = Date.now()): boolean {
  if (product.listing) return false
  const perPack = pricePerPack(product)
  if (perPack == null || !product.inStock) return false
  if (perPack <= HOT_RULE.maxPerPack) return true
  if (product.priority !== 'hot' || product.fulfillmentType !== 'amazon_mx' || !product.restockedAt) return false
  const age = now - Date.parse(product.restockedAt)
  return age < HOT_RULE.restockHours * 60 * 60 * 1000 && perPack <= HOT_RULE.restockMaxPerPack
}

export function fromListing(listing: MarketListing): SealedOffer {
  return {
    id: listing.id,
    setName: '',
    productName: listing.title,
    productType: listing.sealedType ?? 'Otro',
    language: inferSealedLanguage(listing.title, listing.language),
    packsCount: listing.packCount,
    msrpMxn: null,
    bestPriceMxn: listing.priceMxn,
    storeName: null,
    affiliateUrl: null,
    imageUrl: listing.photos[0]?.thumbUrl ?? null,
    countryCode: '',
    priority: 'normal',
    inStock: true,
    updatedAt: listing.createdAt,
    sellerBadge: null,
    fulfillmentType: null,
    releaseDate: null,
    restockedAt: null,
    listing,
  }
}

/** Producto Cerrado visible: Amazon MX y vendedores verificados. Cualquier otra fuente queda fuera. */
export function isPublicSealedOffer(product: SealedOffer): boolean {
  if (product.listing) return true
  const store = (product.storeName ?? '').toLowerCase()
  if (store.includes('mercado')) return false
  if (product.fulfillmentType === 'full' || product.fulfillmentType === 'official_store') return false
  return product.fulfillmentType === 'amazon_mx' || store.includes('amazon')
}

export function matchesSealedType(productType: string, filter: string): boolean {
  if (filter === 'all') return true
  if (filter === 'tin') {
    const folded = productType.toLowerCase()
    return folded.includes('tin') || folded.includes('collection') || folded.includes('colección')
  }
  if (filter === 'Blister') return productType.toLowerCase().includes('blister')
  return productType === filter
}

export function matchesSealedQuery(product: SealedOffer, query: string): boolean {
  return matchesSearch(query, product.language, [product.productName, product.setName, product.productType, product.storeName, product.listing?.storeName])
}

function compareValues(left: number | null, right: number | null, direction: 1 | -1 = 1): number {
  if (left == null || right == null) return Number(left == null) - Number(right == null)
  return (left - right) * direction
}

export function compareSealedOffers(left: SealedOffer, right: SealedOffer, sort: SealedSort): number {
  const newest = right.updatedAt.localeCompare(left.updatedAt)
  if (sort === 'recent') return newest
  const stock = Number(!left.inStock) - Number(!right.inStock)
  if (stock !== 0) return stock
  if (sort === 'price-asc') return compareValues(left.bestPriceMxn, right.bestPriceMxn) || newest
  if (sort === 'price-desc') return compareValues(left.bestPriceMxn, right.bestPriceMxn, -1) || newest
  return compareValues(pricePerPack(left), pricePerPack(right)) || newest
}

export type SealedBrowseFilter = {
  query: string
  store: string
  type: string
  language: string
  state: string
  delivery: string
  showSoldOut: boolean
  sort: SealedSort
}

export function offerStoreId(product: SealedOffer): string | null {
  if (product.listing) return `vendedor:${product.listing.userId}`
  return product.storeName ? `fuente:${product.storeName}` : null
}

export function visibleSealedOffers(rows: SealedOffer[], filter: SealedBrowseFilter): SealedOffer[] {
  return rows
    .filter((row) => isPublicSealedOffer(row))
    .filter((row) => row.inStock || filter.showSoldOut)
    .filter((row) => {
      if (filter.store !== 'all' && offerStoreId(row) !== filter.store) return false
      if (!matchesSealedQuery(row, filter.query)) return false
      if (!matchesSealedType(row.productType, filter.type)) return false
      if (filter.language !== 'all' && row.language !== filter.language) return false
      if (row.listing) {
        if (filter.state !== 'all' && row.listing.state !== filter.state) return false
        if (filter.delivery !== 'all') {
          const field = filter.delivery === 'personal' ? row.listing.deliveryPersonal : filter.delivery === 'pickup' ? row.listing.deliveryPickup : row.listing.deliveryShipping
          if (!field) return false
        }
      } else if (filter.state !== 'all' || (filter.delivery !== 'all' && filter.delivery !== 'shipping')) {
        return false
      }
      return true
    })
    .slice()
    .sort((left, right) => compareSealedOffers(left, right, filter.sort))
}
