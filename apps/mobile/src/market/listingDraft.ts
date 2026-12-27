/** Precio de una publicación en MXN. Acepta `1016`, `1,016` y `8.41`. */
export function parseListingPrice(text: string): number | null {
  const trimmed = text.trim().replace(/\s/g, '')
  if (!trimmed) return null
  const normalized = trimmed.includes(',') && !trimmed.includes('.') ? trimmed.replace(/,/g, '') : trimmed.replace(/,/g, '')
  const value = Number(normalized)
  if (!Number.isFinite(value) || value <= 0) return null
  return Math.round(value * 100) / 100
}

export const LISTING_FORM_HINT = 'Ingresa el nombre de la carta y un precio válido en MXN.'

export function listingFormIssue(title: string, price: string): string | null {
  if (!title.trim() || parseListingPrice(price) == null) return LISTING_FORM_HINT
  return null
}
