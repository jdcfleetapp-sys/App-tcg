import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setQuotes, type GroupCatalog } from './match'

function catalog(name: string, rows: [id: number, card: string, number: string, prices: Record<string, number | null>][]): GroupCatalog {
  return {
    group: { groupId: 1, name },
    products: rows.map(([productId, card, value]) => ({
      productId,
      name: card,
      extendedData: [{ name: 'Number', value }, { name: 'Rarity', value: 'Common' }],
    })),
    prices: rows.flatMap(([productId, , , prices]) =>
      Object.entries(prices).map(([subTypeName, marketPrice]) => ({ productId, subTypeName, marketPrice })),
    ),
  }
}

describe('setQuotes', () => {
  it('lista solo los acabados de cada carta, con su precio o null', () => {
    const quotes = setQuotes(
      catalog('SV: 151', [
        [1, 'Squirtle', '007/165', { Normal: 0.3, 'Reverse Holofoil': 0.9 }],
        [2, 'Blastoise ex', '009/165', { Holofoil: 8 }],
        [3, 'Caterpie', '010/165', { Normal: 0.1, 'Reverse Holofoil': null }],
      ]),
    )
    assert.deepEqual(
      quotes.map((quote) => quote.variants.map((variant) => [variant.key, variant.marketUsd])),
      [
        [['normal', 0.3], ['reverse-holofoil', 0.9]],
        [['holofoil', 8]],
        [['normal', 0.1], ['reverse-holofoil', null]],
      ],
    )
    assert.equal(quotes[0].marketUsd, 0.3)
  })

  it('suma Shadowless y 1ª Edición del grupo hermano', () => {
    const [quote] = setQuotes(catalog('Base Set', [[1, 'Charizard', '004/102', { Holofoil: 400 }]]), [
      catalog('Base Set (Shadowless)', [[9, 'Charizard', '004/102', { 'Unlimited Holofoil': 1500, '1st Edition Holofoil': 20000 }]]),
    ])
    assert.deepEqual(quote.variants.map((variant) => [variant.key, variant.marketUsd]), [
      ['unlimitedHolofoil', 400],
      ['shadowlessHolofoil', 1500],
      ['1stEditionHolofoil', 20000],
    ])
  })
})
