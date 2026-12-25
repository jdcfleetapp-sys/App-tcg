export type CardHit = {
  id: string
  name: string
  nameEn: string
  nameEs: string | null
  localId: string
  numberLabel: string
  setId: string
  setName: string
  setNameEs: string | null
  setNameEn: string | null
  imageUrl: string | null
  imageFallbackUrl: string | null
  imageEs: string | null
  imageEn: string | null
  imageMarket?: string | null
  nameJa?: string | null
}

export type BilingualSet = {
  id: string
  nameEs: string
  nameEn: string
  logo: string | null
  cardCount: number | null
  /** Total impreso en la carta (sin secretas): el 165 de `1/165`. */
  officialCount: number | null
}
