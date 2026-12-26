import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ asked: [] as string[], cached: {} as Record<string, unknown> }))
vi.mock('@kardexia/shared/pricing/priceHistory', () => ({
  loadCachedQuotes: async (ids: string[]) => new Map(ids.map((id) => [id, state.cached])),
}))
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
    if (name === 'Neo Revelation') return [{ number: '59', name: 'zubat', label: 'Zubat', marketUsd: 0.65, rarity: 'Common', variants: [{ id: 'normal', tcgUsd: 0.65 }] }]
    if (name !== 'Burning Shadows') return []
    return [{ number: '20', name: 'charizard gx', label: 'Charizard GX', marketUsd: 20, rarity: 'Ultra Rare', variants: [{ id: 'holofoil', tcgUsd: 20 }] }]
  },
  hasSpanishCard: async (cardId: string) => !cardId.startsWith('neo3-'),
  hasSpanishSet: async (setId: string) => setId !== 'neo3',
}))

import type { CardHit } from '../../services/tcgdex'
import { calculateCardPrices } from '@kardexia/shared/pricing/priceEngine'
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

describe('carta sin edición en español', () => {
  it('con ES-LATAM cotiza en EN, igual que la ficha', async () => {
    const zubat = { id: 'neo3-59', name: 'Zubat', nameEn: 'Zubat', localId: '59', numberLabel: '59/64', setId: 'neo3', setName: 'Neo Revelation', setNameEn: 'Neo Revelation' } as CardHit
    state.cached = { priceMxn: null, rarity: 'Common', tcgUsd: 0.65, cmEur: null }
    const featured = (await loadSearchQuotes([zubat], 'ES-LATAM', () => undefined)).get('neo3-59')
    const sheet = calculateCardPrices({ tcgUsd: 0.65, marketUsd: 0.65, cmEur: null, usdToMxn: 20, eurToMxn: 22, rarity: 'Common', condition: 'NM', language: 'EN' })
    expect(featured?.priceMxn).toBe(sheet.intercambio)
    expect(featured?.priceMxn).toBe(13)
  })
})
