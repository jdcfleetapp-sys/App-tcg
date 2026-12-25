import type { CardCondition, CardLanguage } from '../pricing/priceEngine.ts'

export type ListingCategory = 'card' | 'sealed'
export type ListingStatus = 'active' | 'sold' | 'expired' | 'paused'

export type ListingPhotoAsset = {
  fullPath: string
  thumbPath: string
  fullUrl: string
  thumbUrl: string
  provider: 'supabase' | 'r2'
}

/** Lo que escribe el vendedor. Tienda, WhatsApp y vigencia los pone la base. */
export type ListingInput = {
  id: string
  userId: string
  category: ListingCategory
  /** Nombre de la carta o título del producto sellado. */
  title: string
  cardId: string | null
  setName: string | null
  localId: string | null
  officialImageUrl: string | null
  binderCardId: string | null
  language: CardLanguage
  /** null en gradeadas y sellado. */
  condition: CardCondition | null
  variant: string
  isGraded: boolean
  gradingCompany: string | null
  grade: string | null
  sealedType: string | null
  /** Solo sellado. null: no se muestra cantidad ni precio por sobre. */
  packCount: number | null
  description: string | null
  priceMxn: number | null
  stock: number
  purchaseUrl: string | null
  photos: ListingPhotoAsset[]
  /** Sin estado, la base usa la ubicación de la tienda. */
  state: string | null
  city: string | null
  deliveryPersonal: boolean
  deliveryShipping: boolean
  deliveryPickup: boolean
}

export type MarketListing = ListingInput & {
  storeName: string
  /** null si la cuenta no tiene página de tienda. */
  storeSlug: string | null
  /** Logo de la tienda o foto del vendedor. null en su propia página, donde ya sale en la cabecera. */
  storePhotoUrl: string | null
  contactWhatsapp: string | null
  status: ListingStatus
  expiresAt: string
  createdAt: string
}
