import { shownAmount } from '../../lib/currency'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { suggestedPacks } from '../../lib/sealedPacks'
import type { ListingCategory, MarketListing } from '../../services/market'
import type { ListingPhotoAsset } from '../../services/mediaStorage'
import type { ListingSeed } from './types'

export type DraftCard = {
  cardId: string
  name: string
  setName: string | null
  localId: string | null
  imageUrl: string | null
  variant: string
  binderCardId: string | null
}

export type ListingDraft = {
  /** Con id se edita; sin id se crea. */
  id: string | null
  category: ListingCategory
  card: DraftCard | null
  title: string
  sealedType: string
  /** Vacío o 0: no se muestra. */
  packs: string
  description: string
  language: CardLanguage
  condition: CardCondition
  isGraded: boolean
  gradingCompany: string
  grade: string
  price: string
  stock: string
  purchaseUrl: string
  photos: ListingPhotoAsset[]
  /** Vacío: el formulario lo llena con los datos de la tienda. */
  state: string
  city: string
  deliveryPersonal: boolean
  deliveryShipping: boolean
  deliveryPickup: boolean
  /** Precio de referencia de Kardexia, si se conoce. */
  reference: number | null
}

export function emptyDraft(): ListingDraft {
  return {
    id: null,
    category: 'card',
    card: null,
    title: '',
    sealedType: 'ETB',
    packs: suggestedPacks('ETB', 'ES-LATAM'),
    description: '',
    language: 'ES-LATAM',
    condition: 'NM',
    isGraded: false,
    gradingCompany: 'PSA',
    grade: '10',
    price: '',
    stock: '1',
    purchaseUrl: '',
    photos: [],
    state: '',
    city: '',
    deliveryPersonal: false,
    deliveryShipping: true,
    deliveryPickup: false,
    reference: null,
  }
}

export function draftFromSeed(seed: ListingSeed): ListingDraft {
  return {
    ...emptyDraft(),
    card: {
      cardId: seed.cardId,
      name: seed.cardName,
      setName: seed.setName,
      localId: seed.localId,
      imageUrl: seed.officialImageUrl,
      variant: seed.variant || 'normal',
      binderCardId: seed.binderCardId,
    },
    language: seed.language,
    condition: seed.condition,
    price: seed.suggested.intercambio == null ? '' : String(shownAmount(seed.suggested.intercambio)),
    reference: seed.suggested.intercambio,
  }
}

/** Al duplicar no se copian las fotos: cada carta es distinta, y borrar una no debe afectar a la otra. */
export function draftFromListing(listing: MarketListing, mode: 'edit' | 'duplicate'): ListingDraft {
  const base = emptyDraft()
  return {
    ...base,
    id: mode === 'edit' ? listing.id : null,
    category: listing.category,
    card: listing.cardId
      ? {
          cardId: listing.cardId,
          name: listing.title,
          setName: listing.setName,
          localId: listing.localId,
          imageUrl: listing.officialImageUrl,
          variant: listing.variant,
          binderCardId: mode === 'edit' ? listing.binderCardId : null,
        }
      : null,
    title: listing.category === 'sealed' ? listing.title : '',
    sealedType: listing.sealedType ?? base.sealedType,
    packs: listing.packCount == null ? '' : String(listing.packCount),
    description: listing.description ?? '',
    language: listing.language,
    condition: listing.condition ?? base.condition,
    isGraded: listing.isGraded,
    gradingCompany: listing.gradingCompany ?? base.gradingCompany,
    grade: listing.grade ?? base.grade,
    price: listing.priceMxn == null ? '' : String(listing.priceMxn),
    stock: String(listing.stock),
    purchaseUrl: listing.purchaseUrl ?? '',
    photos: mode === 'edit' ? listing.photos : [],
    state: listing.state ?? '',
    city: listing.city ?? '',
    deliveryPersonal: listing.deliveryPersonal,
    deliveryShipping: listing.deliveryShipping,
    deliveryPickup: listing.deliveryPickup,
  }
}
