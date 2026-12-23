import type { SellerType } from '../../services/profile'

export const SELLER_TYPES: { id: SellerType; label: string; hint: string }[] = [
  { id: 'physical', label: 'Tienda física', hint: 'Tengo un local que se puede visitar' },
  { id: 'online', label: 'Tienda en línea', hint: 'Vendo por redes o página web' },
  { id: 'both', label: 'Física y en línea', hint: 'Local y ventas por internet' },
  { id: 'individual', label: 'Particular', hint: 'Vendo cartas de mi colección' },
]

export function sellerTypeLabel(type: SellerType): string {
  return SELLER_TYPES.find((item) => item.id === type)?.label ?? 'Particular'
}

export function hasStorefront(type: SellerType): boolean {
  return type === 'physical' || type === 'both'
}

/** Acepta `@usuario`, `usuario` o el link completo. `null` si no se entiende. */
export function normalizeSocial(raw: string, site: 'facebook' | 'instagram'): string | null {
  const value = raw.trim()
  if (!value) return ''
  if (/^@?[a-z0-9._-]{2,60}$/i.test(value) && !/\.(com|me)$/i.test(value)) {
    return `https://www.${site}.com/${value.replace(/^@/, '')}`
  }
  const url = parseUrl(value)
  if (!url || url.pathname.length < 2) return null
  const host = url.hostname.toLowerCase()
  const allowed = site === 'facebook' ? /(^|\.)(facebook\.com|fb\.com|fb\.me)$/ : /^(www\.)?instagram\.com$/
  if (!allowed.test(host)) return null
  url.protocol = 'https:'
  return url.toString()
}

export function normalizeWebsite(raw: string): string | null {
  const value = raw.trim()
  if (!value) return ''
  const url = parseUrl(value)
  return url && /\.[a-z]{2,}$/i.test(url.hostname) ? url.toString() : null
}

function parseUrl(value: string): URL | null {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}
