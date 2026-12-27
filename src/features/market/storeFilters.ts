import { MEXICO_STATES } from '../../data/mexicoStates'
import { foldText } from '../../lib/searchText'
import type { StoreSummary } from '../../services/stores'

export type StoreDelivery = 'all' | 'shipping' | 'personal'
export type StoreSort = 'listings' | 'recent' | 'name'

export type StoreFilter = {
  query: string
  /** Estado sin acentos ni mayúsculas, o `all`. */
  state: string
  delivery: StoreDelivery
  /** Solo tiendas con publicaciones activas. */
  active: boolean
}

export const NO_STORE_FILTER: StoreFilter = { query: '', state: 'all', delivery: 'all', active: false }

const STATE_NAMES = new Map<string, string>(MEXICO_STATES.map((state) => [foldText(state), state]))

function stateKey(state: string): string {
  return foldText(state).trim().replace(/\s+/g, ' ')
}

/** Solo los estados con tiendas y cuántas hay. `queretaro` y `Querétaro` son el mismo. */
export function storeStateOptions(stores: StoreSummary[]): [string, string][] {
  const found = new Map<string, { name: string; count: number }>()
  for (const { state, listings } of stores) {
    if (listings === 0) continue
    const key = stateKey(state)
    if (!key) continue
    const current = found.get(key)
    found.set(key, { name: current?.name ?? STATE_NAMES.get(key) ?? state, count: (current?.count ?? 0) + 1 })
  }
  return [
    ['all', 'Todos los estados'],
    ...[...found]
      .sort((left, right) => left[1].name.localeCompare(right[1].name, 'es'))
      .map(([key, { name, count }]): [string, string] => [key, `${name} (${count})`]),
  ]
}

export function hasStoreFilter(filter: StoreFilter): boolean {
  return filter.query.trim() !== '' || filter.state !== 'all' || filter.delivery !== 'all' || filter.active
}

function matches(store: StoreSummary, filter: StoreFilter): boolean {
  if (store.listings === 0) return false
  if (filter.state !== 'all' && stateKey(store.state) !== stateKey(filter.state)) return false
  if (filter.delivery === 'shipping' && !store.ships) return false
  if (filter.delivery === 'personal' && !store.meetsInPerson) return false
  if (filter.active && store.listings === 0) return false
  const text = foldText([store.name, store.city, store.state].join(' '))
  return foldText(filter.query).split(/\s+/).every((word) => text.includes(word))
}

/** Los empates quedan de la A a la Z. Sin publicaciones no hay fecha: esas tiendas van al final de `recent`. */
function compare(left: StoreSummary, right: StoreSummary, sort: StoreSort): number {
  const byName = left.name.localeCompare(right.name, 'es', { sensitivity: 'base' })
  if (sort === 'listings') return right.listings - left.listings || byName
  if (sort === 'recent') return (right.lastListingAt ?? '').localeCompare(left.lastListingAt ?? '') || byName
  return byName
}

export function visibleStores(stores: StoreSummary[], filter: StoreFilter, sort: StoreSort): StoreSummary[] {
  return stores.filter((store) => matches(store, filter)).sort((left, right) => compare(left, right, sort))
}
