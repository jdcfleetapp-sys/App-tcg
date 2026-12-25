export type MarketSection = 'sealed' | 'p2p' | 'stores'

/** `?tab=` de cada pestaña. Producto Cerrado es la inicial y no lleva. */
const PARAM: Record<MarketSection, string | null> = { sealed: null, p2p: 'cartas', stores: 'tiendas' }

export function sectionFromSearch(search: string): MarketSection | null {
  const value = new URLSearchParams(search).get('tab')
  if (!value) return null
  return (Object.keys(PARAM) as MarketSection[]).find((section) => PARAM[section] === value) ?? null
}

/** La misma dirección con la pestaña puesta; conserva cualquier otro parámetro. */
export function searchForSection(search: string, section: MarketSection): string {
  const params = new URLSearchParams(search)
  const value = PARAM[section]
  if (value) params.set('tab', value)
  else params.delete('tab')
  const next = params.toString()
  return next ? `?${next}` : ''
}
