import { roundCents } from '../../../../packages/shared/src/pricing/currency.ts'

/** Precio de una publicación en MXN. Acepta `1016`, `1,016`, `8.41` y `8,41`. */
export function parseListingPrice(text: string): number | null {
  const trimmed = text.trim().replace(/\s/g, '')
  if (!trimmed) return null
  // Algunos teclados escriben el decimal con coma: `8,41` son 8.41, no 841.
  const value = Number(/^\d+,\d{1,2}$/.test(trimmed) ? trimmed.replace(',', '.') : trimmed.replace(/,/g, ''))
  if (!Number.isFinite(value) || value <= 0) return null
  return roundCents(value)
}

export function parseListingStock(text: string): number | null {
  const value = Number(text.trim())
  if (!Number.isInteger(value) || value < 1 || value > 999) return null
  return value
}

/** null si está vacío, undefined si no es un link válido. */
export function readPurchaseUrl(raw: string): string | null | undefined {
  const value = raw.trim()
  if (!value) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`)
    const web = url.protocol === 'https:' || url.protocol === 'http:'
    return web && !url.username && /\.[a-z]{2,}$/i.test(url.hostname) ? url.toString() : undefined
  } catch {
    return undefined
  }
}

export const LISTING_FORM_HINT = 'Ingresa el nombre de la carta y un precio válido en MXN.'

export function listingFormIssue(title: string, price: string): string | null {
  if (!title.trim() || parseListingPrice(price) == null) return LISTING_FORM_HINT
  return null
}

export const MOBILE_SEALED_TYPES = [
  ['ETB', 'ETB'],
  ['Booster Box', 'Booster Box'],
  ['Blister', 'Blíster'],
  ['Booster Bundle', 'Paquete'],
  ['Otro', 'Otro'],
] as const

export type ListingDraft = {
  category: 'card' | 'sealed'
  title: string
  picked: boolean
  sealedType: string
  price: string
  stock: string
  purchaseUrl: string
  photos: number
}

/** Una sola validación inline para el alta de Mi tienda. */
export function listingDraftIssue(draft: ListingDraft): string | null {
  if (draft.category === 'card' && !draft.picked && draft.title.trim().length < 2) return 'Busca y elige la carta, o escribe el título.'
  if (draft.category === 'card' && !draft.picked) return 'Elige la carta del catálogo para publicar.'
  if (draft.category === 'sealed' && draft.title.trim().length < 2) return 'Escribe el título del producto.'
  if (draft.category === 'sealed' && !MOBILE_SEALED_TYPES.some(([id]) => id === draft.sealedType)) return 'Elige el tipo de sellado.'
  if (parseListingPrice(draft.price) == null) return 'Escribe un precio en MXN mayor que cero.'
  if (parseListingStock(draft.stock) == null) return 'El stock va de 1 a 999.'
  if (readPurchaseUrl(draft.purchaseUrl) === undefined) return 'Revisa el link de compra.'
  if (draft.category === 'card' && draft.photos < 1) return 'Agrega al menos una foto de la carta.'
  return null
}
