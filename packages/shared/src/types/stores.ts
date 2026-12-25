export type SellerType = 'physical' | 'online' | 'both' | 'individual'

export type PublicStore = {
  sellerId: string
  slug: string
  name: string
  type: SellerType
  /** Logo de la tienda o, si no tiene, la foto de perfil del vendedor. */
  photoUrl: string | null
  bannerUrl: string | null
  about: string
  city: string
  state: string
  ships: boolean
  meetsInPerson: boolean
  whatsapp: string
  facebookUrl: string
  instagramUrl: string
  websiteUrl: string
}

/** Lo que muestra Mercado de cada tienda. Sin WhatsApp ni redes: eso queda en su página. */
export type StoreSummary = Pick<PublicStore, 'sellerId' | 'slug' | 'name' | 'photoUrl' | 'city' | 'state' | 'ships' | 'meetsInPerson'> & {
  /** Publicaciones activas y vigentes. */
  listings: number
  /** Fecha de la más reciente de esas publicaciones. */
  lastListingAt: string | null
}
