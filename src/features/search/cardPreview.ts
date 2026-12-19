export type CardPreview = {
  id: string
  name: string
  imageUrl: string | null
  imageFallbackUrl: string | null
  setName: string
  numberLabel: string
  rarity: string | null
  priceMxn: number | null
}

const cache = new Map<string, CardPreview>()

export function rememberCardPreview(preview: CardPreview) {
  cache.set(preview.id, preview)
}

export function readCardPreview(id: string): CardPreview | null {
  return cache.get(id) ?? null
}
