import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ asked: [] as string[], cached: {} as Record<string, unknown> }))
vi.mock('@kardexia/shared/pricing/priceHistory', () => ({ loadCachedQuotes: async () => new Map([['sm3-20', state.cached]]) }))
vi.mock('@kardexia/shared/pricing/fx', async (original) => ({ ...(await original<object>()), getFxRates: async () => ({ usdToMxn: 20, eurToMxn: 22 }) }))
vi.mock('@kardexia/shared/catalog/tcgdex', async (original) => ({
  ...(await original<object>()),
  getEuropeanPrices: async () => ({ variants: [{ id: 'holofoil', tcgUsd: null, cmEur: 10 }], rarity: 'Ultra Rare' }),
}))
vi.mock('@kardexia/shared/catalog/sets', async (original) => ({
  ...(await original<object>()),
  // Como TCGCSV: solo reconoce el nombre en inglés.
  loadSetQuotes: async (_setId: string, name: string) => {
    state.asked.push(name)
    if (name !== 'Burning Shadows') return []
    return [{ number: '20', name: 'charizard gx', label: 'Charizard GX', marketUsd: 20, rarity: 'Ultra Rare', variants: [{ id: 'holofoil', tcgUsd: 20 }] }]
  },
}))

import type { CardHit } from '../../services/tcgdex'
import { loadSearchQuotes } from './searchQuotes'

const hit = { id: 'sm3-20', name: 'Charizard GX', nameEn: 'Charizard GX', localId: '20', numberLabel: '20', setId: 'sm3', setName: 'Sombras Ardientes', setNameEn: null } as CardHit
const priceOf = async (language: 'EN' | 'ES-LATAM') => (await loadSearchQuotes([hit], language, () => undefined, { sheetPrices: true })).get('sm3-20')

beforeEach(() => {
  state.asked = []
  state.cached = { priceMxn: 1, rarity: null, tcgUsd: 0.05, cmEur: 0.05 }
})

describe('precio de Destacadas', () => {
  it('pide el set por su nombre en inglés y no se queda con el precio guardado', async () => {
    expect(await priceOf('EN')).toMatchObject({ tcgUsd: 20, priceMxn: 400, variantId: 'holofoil' })
    expect(state.asked).toEqual(['Burning Shadows'])
  })

  it('en español mezcla Cardmarket y TCGplayer del día, como la ficha', async () => {
    expect((await priceOf('ES-LATAM'))?.priceMxn).toBe(Math.round(0.6 * 10 * 22 + 0.4 * 20 * 20))
  })

  it('deja el guardado de hoy, que es el que usa la ficha', async () => {
    state.cached = { priceMxn: 333, rarity: null, tcgUsd: 1, cmEur: 1, current: true }
    expect((await priceOf('ES-LATAM'))?.priceMxn).toBe(333)
  })
})
