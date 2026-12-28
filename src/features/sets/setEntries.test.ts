import { beforeEach, expect, it, vi } from 'vitest'

const source = vi.hoisted(() => ({ cache: new Map<string, unknown>(), asked: [] as string[] }))
vi.mock('@kardexia/shared/collection/binders', async (original) => ({ ...(await original<object>()), loadPriceCache: async () => source.cache }))
vi.mock('@kardexia/shared/catalog/tcgdex', async (original) => ({
  ...(await original<object>()),
  getEuropeanPrices: async (id: string) => {
    source.asked.push(id)
    return { variants: [{ id: 'normal', tcgUsd: 3, cmEur: 4 }], rarity: 'Rare' }
  },
}))

import { mergeMarketPrices } from '../../services/cardVariants'
import type { SetCard, SetQuote } from '../../services/sets'
import { quoteVariant } from '../../services/variantPrices'
import type { FxRates } from '../../services/fx'
import { buildSetEntries } from './setEntries'
import { loadSheetFacts, type SheetFacts } from './setPrices'

const fx = { usdToMxn: 18, eurToMxn: 21 } as FxRates
const card = { id: 'me06-131', localId: '131', name: "Zinnia's Trust", nameEn: "Zinnia's Trust", numberLabel: '131/103' } as SetCard
const usd = [{ id: 'normal', tcgUsd: 5, cmEur: null }, { id: 'reverse-holofoil', tcgUsd: 8, cmEur: null }]
const quotes: SetQuote[] = [{ number: '131', name: "zinnia's trust", label: "Zinnia's Trust", marketUsd: 5, rarity: 'Common', variants: usd }]

async function entriesFor(language: 'EN' | 'ES-LATAM', masterSet = false) {
  let facts = new Map<string, SheetFacts>()
  await loadSheetFacts([card], quotes, language, (next) => (facts = next), () => true)
  return buildSetEntries([card], quotes, masterSet, language, fx, facts)
}

beforeEach(() => {
  source.cache = new Map()
  source.asked = []
})

it('Expansiones muestra el mismo ES-LATAM que la ficha, con y sin Master Set', async () => {
  // Así arma la ficha sus variantes: TCGplayer del set y Cardmarket de TCGdex.
  const sheet = mergeMarketPrices(usd, [{ id: 'normal', tcgUsd: 3, cmEur: 4 }]).map(
    (variant) => quoteVariant(variant, { rarity: 'Rare', condition: 'NM', language: 'ES-LATAM', fx }).intercambio,
  )
  expect((await entriesFor('ES-LATAM'))[0]!.priceMxn).toBe(sheet[0])
  expect((await entriesFor('ES-LATAM', true)).map((entry) => entry.priceMxn)).toEqual(sheet)
  // 0.6 × 84 + 0.4 × 90 = 86.4 pasa del techo (81). La Reverse no tiene EUR propio: 144 × 0.85.
  expect(sheet).toEqual([81, 122.4])
})

it('EN no pide Cardmarket si ya hay USD', async () => {
  expect((await entriesFor('EN'))[0]!.priceMxn).toBe(90)
  expect(source.asked).toEqual([])
})

it('con precio guardado hoy usa ese, que es el que abre la ficha', async () => {
  source.cache.set(card.id, {
    rarity: 'Rare', updated_at: new Date().toISOString(),
    variants_pricing: { source: 'tcgcsv', variants: { normal: { tcgUsd: 6, cmEur: 3 } } },
  })
  expect((await entriesFor('ES-LATAM'))[0]!.priceMxn).toBe(Math.round(0.6 * 63 + 0.4 * 108))
  expect(source.asked).toEqual([])
})
