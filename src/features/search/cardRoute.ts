import type { CardLanguage } from '../../engine/priceEngine'

const CARD_PATH = /^\/carta\/([^/]+)\/?$/

export type CardRouteQuery = {
  lang: CardLanguage | null
  variant: string | null
}

function decodeId(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function asLanguage(value: string | null): CardLanguage | null {
  if (value === 'ES-LATAM' || value === 'EN' || value === 'JP') return value
  return null
}

/** `/carta/:cardId`, con el id tal como viene en el catálogo. */
export function cardIdFromPath(path = window.location.pathname): string | null {
  const match = CARD_PATH.exec(path)
  if (!match?.[1]) return null
  const id = decodeId(match[1]).trim()
  return id || null
}

export function cardQueryFromSearch(search = window.location.search): CardRouteQuery {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const variant = params.get('variant')?.trim() || null
  return { lang: asLanguage(params.get('lang')), variant }
}

/** Enlace compartible. `lang` y `variant` conservan el contexto de Explorar o de la carpeta. */
export function cardPath(cardId: string, query: { lang?: CardLanguage | null; variant?: string | null } = {}): string {
  const params = new URLSearchParams()
  if (query.lang) params.set('lang', query.lang)
  if (query.variant) params.set('variant', query.variant)
  const search = params.toString()
  return `/carta/${encodeURIComponent(cardId)}${search ? `?${search}` : ''}`
}
