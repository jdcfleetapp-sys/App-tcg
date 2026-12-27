import { describe, expect, it } from 'vitest'
import type { StoreSummary } from '../../services/stores'
import { hasStoreFilter, NO_STORE_FILTER, storeStateOptions, visibleStores, type StoreFilter, type StoreSort } from './storeFilters'

const store = (name: string, patch: Partial<StoreSummary> = {}): StoreSummary => ({
  sellerId: name,
  slug: name.toLowerCase(),
  name,
  photoUrl: null,
  city: '',
  state: '',
  ships: false,
  meetsInPerson: false,
  listings: 0,
  lastListingAt: null,
  ...patch,
})

const STORES = [
  store('Dragón TCG', { city: 'Mérida', state: 'Yucatán', listings: 4, ships: true, lastListingAt: '2026-12-01T00:00:00Z' }),
  store('Ámbar Cartas', { city: 'Querétaro', state: 'Querétaro', listings: 9, meetsInPerson: true, lastListingAt: '2026-11-01T00:00:00Z' }),
  store('Zona Holo', { city: 'San Juan del Río', state: 'queretaro ', ships: true }),
  store('beta Store', { city: 'León', state: 'Guanajuato', listings: 4, ships: true, meetsInPerson: true, lastListingAt: '2026-12-20T00:00:00Z' }),
]

const names = (filter: Partial<StoreFilter> = {}, sort: StoreSort = 'name') =>
  visibleStores(STORES, { ...NO_STORE_FILTER, ...filter }, sort).map((entry) => entry.name)

describe('visibleStores', () => {
  it('busca por nombre, ciudad o estado sin acentos ni mayúsculas', () => {
    expect(names({ query: 'dragon' })).toEqual(['Dragón TCG'])
    expect(names({ query: 'LEON' })).toEqual(['beta Store'])
    expect(names({ query: 'querétaro' })).toEqual(['Ámbar Cartas'])
    expect(names({ query: '  holo   rio ' })).toEqual([])
  })

  it('filtra por estado con o sin acento', () => {
    expect(names({ state: 'queretaro' })).toEqual(['Ámbar Cartas'])
    expect(names({ state: 'Querétaro' })).toEqual(['Ámbar Cartas'])
  })

  it('oculta las tiendas sin publicaciones activas', () => {
    expect(names()).toEqual(['Ámbar Cartas', 'beta Store', 'Dragón TCG'])
    expect(names({ active: true })).toEqual(['Ámbar Cartas', 'beta Store', 'Dragón TCG'])
  })

  it('combina filtros y queda vacío si nadie coincide', () => {
    expect(names({ state: 'queretaro', active: true })).toEqual(['Ámbar Cartas'])
    expect(names({ delivery: 'shipping', active: true })).toEqual(['beta Store', 'Dragón TCG'])
    expect(names({ delivery: 'personal', query: 'leon' })).toEqual(['beta Store'])
    expect(names({ state: 'yucatan', delivery: 'personal' })).toEqual([])
  })

  it('ordena por publicaciones, por la más reciente y de la A a la Z', () => {
    expect(names({}, 'listings')).toEqual(['Ámbar Cartas', 'beta Store', 'Dragón TCG'])
    expect(names({}, 'recent')).toEqual(['beta Store', 'Dragón TCG', 'Ámbar Cartas'])
    expect(names({}, 'name')).toEqual(['Ámbar Cartas', 'beta Store', 'Dragón TCG'])
  })
})

describe('opciones y filtros activos', () => {
  it('junta los estados escritos distinto y cuenta sus tiendas', () => {
    expect(storeStateOptions(STORES)).toEqual([
      ['all', 'Todos los estados'],
      ['guanajuato', 'Guanajuato (1)'],
      ['queretaro', 'Querétaro (1)'],
      ['yucatan', 'Yucatán (1)'],
    ])
  })

  it('solo hay algo que limpiar con un filtro puesto', () => {
    expect(hasStoreFilter(NO_STORE_FILTER)).toBe(false)
    expect(hasStoreFilter({ ...NO_STORE_FILTER, query: '  ' })).toBe(false)
    expect(hasStoreFilter({ ...NO_STORE_FILTER, active: true })).toBe(true)
  })
})
