import { MEXICO_STATES } from '../../data/mexicoStates'

export type DeliveryId = 'personal' | 'shipping' | 'pickup'

export type ListingDelivery = {
  deliveryPersonal: boolean
  deliveryShipping: boolean
  deliveryPickup: boolean
}

export type ListingPlace = { state: string | null; city: string | null }

export type PlaceFilter = { state: string; city: string; delivery: DeliveryId | 'all' }

export const NO_PLACE_FILTER: PlaceFilter = { state: 'all', city: 'all', delivery: 'all' }

export const DELIVERY_LABELS: readonly (readonly [DeliveryId, string])[] = [
  ['personal', 'Entrega personal'],
  ['shipping', 'Envío nacional'],
  ['pickup', 'Recoger en tienda'],
]

const FIELD = {
  personal: 'deliveryPersonal',
  shipping: 'deliveryShipping',
  pickup: 'deliveryPickup',
} as const satisfies Record<DeliveryId, keyof ListingDelivery>

export function deliveryField(id: DeliveryId): keyof ListingDelivery {
  return FIELD[id]
}

export function offersDelivery(listing: ListingDelivery, id: DeliveryId): boolean {
  return listing[FIELD[id]]
}

export function matchesPlaceFilter(listing: ListingPlace & ListingDelivery, filter: PlaceFilter): boolean {
  if (filter.state !== 'all' && listing.state !== filter.state) return false
  if (filter.city !== 'all' && listing.city !== filter.city) return false
  return filter.delivery === 'all' || offersDelivery(listing, filter.delivery)
}

function sorted(values: (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort((left, right) => left.localeCompare(right, 'es'))
}

/** Solo los estados con publicaciones, igual que el filtro de tiendas. */
export function stateOptions(places: ListingPlace[]): [string, string][] {
  return [['all', 'Todo México'], ...sorted(places.map((place) => place.state)).map((state): [string, string] => [state, state])]
}

export function cityOptions(places: ListingPlace[], state: string): [string, string][] {
  const cities = state === 'all' ? [] : sorted(places.filter((place) => place.state === state).map((place) => place.city))
  return [['all', 'Todas las ciudades'], ...cities.map((city): [string, string] => [city, city])]
}

/** Si al recargar ya nadie publica en el lugar elegido, el filtro vuelve a mostrar todo. */
export function activePlaceFilter(places: ListingPlace[], filter: PlaceFilter): PlaceFilter {
  const has = (options: [string, string][], value: string) => options.some(([id]) => id === value)
  if (!has(stateOptions(places), filter.state)) return { ...filter, state: 'all', city: 'all' }
  return has(cityOptions(places, filter.state), filter.city) ? filter : { ...filter, city: 'all' }
}

/** Cuántos filtros están puestos: `values` son los selectores, que sin filtrar valen `all`. */
export function activeFilterCount(values: string[], toggles: boolean[] = []): number {
  return values.filter((value) => value !== 'all').length + toggles.filter(Boolean).length
}

const STATE_SHORT: Record<(typeof MEXICO_STATES)[number], string> = {
  Aguascalientes: 'Ags.',
  'Baja California': 'B.C.',
  'Baja California Sur': 'B.C.S.',
  Campeche: 'Camp.',
  Chiapas: 'Chis.',
  Chihuahua: 'Chih.',
  'Ciudad de México': 'CDMX',
  Coahuila: 'Coah.',
  Colima: 'Col.',
  Durango: 'Dgo.',
  'Estado de México': 'Edomex',
  Guanajuato: 'Gto.',
  Guerrero: 'Gro.',
  Hidalgo: 'Hgo.',
  Jalisco: 'Jal.',
  Michoacán: 'Mich.',
  Morelos: 'Mor.',
  Nayarit: 'Nay.',
  'Nuevo León': 'N.L.',
  Oaxaca: 'Oax.',
  Puebla: 'Pue.',
  Querétaro: 'Qro.',
  'Quintana Roo': 'Q. Roo',
  'San Luis Potosí': 'S.L.P.',
  Sinaloa: 'Sin.',
  Sonora: 'Son.',
  Tabasco: 'Tab.',
  Tamaulipas: 'Tamps.',
  Tlaxcala: 'Tlax.',
  Veracruz: 'Ver.',
  Yucatán: 'Yuc.',
  Zacatecas: 'Zac.',
}

/** `Villahermosa, Tab.`, `Coyoacán, CDMX` o, sin ciudad, `CDMX` y `Tabasco`. */
export function placeLabel({ state, city }: ListingPlace): string | null {
  if (!state) return city
  const short = (STATE_SHORT as Record<string, string>)[state] ?? state
  if (city && city !== state) return `${city}, ${short}`
  return state === 'Ciudad de México' ? short : state
}
