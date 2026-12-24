import { describe, expect, it } from 'vitest'
import { MEXICO_STATES } from '../../data/mexicoStates'
import {
  activePlaceFilter,
  cityOptions,
  matchesPlaceFilter,
  NO_PLACE_FILTER,
  placeLabel,
  stateOptions,
  type DeliveryId,
} from './listingFilters'

const listing = (state: string | null, city: string | null, ...delivery: DeliveryId[]) => ({
  state,
  city,
  deliveryPersonal: delivery.includes('personal'),
  deliveryShipping: delivery.includes('shipping'),
  deliveryPickup: delivery.includes('pickup'),
})
const rows = [
  listing('Tabasco', 'Villahermosa', 'personal', 'shipping'),
  listing('Tabasco', 'Comalcalco', 'pickup'),
  listing('Jalisco', 'Zapopan', 'shipping'),
  listing(null, null, 'shipping'),
]
const match = (filter: Partial<typeof NO_PLACE_FILTER>) =>
  rows.filter((row) => matchesPlaceFilter(row, { ...NO_PLACE_FILTER, ...filter })).map((row) => row.city)

describe('filtros de ubicación y entrega', () => {
  it('sin filtro muestra todo, también lo que no tiene ubicación', () => {
    expect(match({})).toEqual(['Villahermosa', 'Comalcalco', 'Zapopan', null])
  })

  it('combina estado, ciudad y entrega', () => {
    expect(match({ state: 'Tabasco' })).toEqual(['Villahermosa', 'Comalcalco'])
    expect(match({ state: 'Tabasco', city: 'Comalcalco' })).toEqual(['Comalcalco'])
    expect(match({ delivery: 'shipping' })).toEqual(['Villahermosa', 'Zapopan', null])
    expect(match({ delivery: 'personal' })).toEqual(['Villahermosa'])
    expect(match({ state: 'Tabasco', delivery: 'pickup' })).toEqual(['Comalcalco'])
    expect(match({ state: 'Jalisco', delivery: 'pickup' })).toEqual([])
  })

  it('ofrece solo lugares con publicaciones, sin repetir', () => {
    expect(stateOptions(rows).map(([id]) => id)).toEqual(['all', 'Jalisco', 'Tabasco'])
    expect(cityOptions(rows, 'Tabasco').map(([id]) => id)).toEqual(['all', 'Comalcalco', 'Villahermosa'])
    expect(cityOptions(rows, 'all')).toHaveLength(1)
  })

  it('suelta un lugar que ya no tiene publicaciones y conserva la entrega', () => {
    const filter = { state: 'Jalisco', city: 'Zapopan', delivery: 'shipping' } as const
    expect(activePlaceFilter(rows, filter)).toEqual(filter)
    expect(activePlaceFilter(rows.slice(0, 2), filter)).toEqual({ ...NO_PLACE_FILTER, delivery: 'shipping' })
    expect(activePlaceFilter(rows, { ...filter, city: 'Tonalá' })).toEqual({ ...filter, city: 'all' })
  })
})

describe('placeLabel', () => {
  it('abrevia el estado junto a la ciudad', () => {
    expect(placeLabel({ state: 'Tabasco', city: 'Villahermosa' })).toBe('Villahermosa, Tab.')
    expect(placeLabel({ state: 'Ciudad de México', city: 'Coyoacán' })).toBe('Coyoacán, CDMX')
    expect(placeLabel({ state: 'Ciudad de México', city: null })).toBe('CDMX')
    expect(placeLabel({ state: 'Ciudad de México', city: 'Ciudad de México' })).toBe('CDMX')
    expect(placeLabel({ state: 'Tabasco', city: null })).toBe('Tabasco')
    expect(placeLabel({ state: null, city: null })).toBeNull()
  })

  it('tiene abreviatura para los 32 estados', () => {
    expect(MEXICO_STATES).toHaveLength(32)
    for (const state of MEXICO_STATES) expect(placeLabel({ state, city: 'X1' })).not.toBe(`X1, ${state}`)
  })
})
