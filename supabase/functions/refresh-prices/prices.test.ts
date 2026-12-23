import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isCardId, resolveCard, type SourceCard } from '../_shared/cardSource'
import { isFreshPrice, priceRow, type StoredPrice } from './prices'

const now = new Date('2026-12-23T12:00:00Z')
const fx = { usdToMxn: 20, eurToMxn: 22 }
const noImages = { byNumber: {}, byName: {} }
const card: SourceCard = {
  cardId: 'sv1-25',
  japanese: false,
  setId: 'sv1',
  localId: '25',
  nameEn: 'Pikachu',
  nameEs: 'Pikachu',
  setNameEn: 'Scarlet & Violet',
  setName: 'Escarlata y Púrpura',
  rarity: 'Rare',
  imageUrl: 'https://assets.tcgdex.net/es/sv/sv1/25/high.webp',
  variants: [{ id: 'normal', tcgUsd: 1, cmEur: null }],
  declared: ['normal'],
}
const quote = {
  number: '25',
  name: 'pikachu',
  marketUsd: 10,
  rarity: 'Rare',
  variants: [{ id: 'normal', tcgUsd: 10, cmEur: null }],
}
const stored: StoredPrice = {
  card_id: 'sv1-25',
  image_url: 'https://x.test/a.jpg',
  tcg_usd: 9,
  cm_eur: null,
  variants_pricing: { source: 'tcgcsv', declared: [], variants: { normal: { tcgUsd: 9, cmEur: null } } },
  updated_at: '2026-12-23T00:00:00Z',
}

describe('isCardId', () => {
  it('acepta los ids de TCGdex y rechaza rutas, comillas y filtros', () => {
    for (const id of ['base1-4', 'ja:SV2a-025', 'swsh12.5gg-GG01', 'ex10-?', 'ecard2-H01']) assert.ok(isCardId(id), id)
    for (const id of ['', 'base1', 'a/b-1', '../x-1', 'a"-1', 'a,b-1', 'a)-1', 3, null, `${'a'.repeat(90)}-1`]) assert.ok(!isCardId(id), String(id))
  })
})

describe('isFreshPrice', () => {
  it('caduca a las 24 horas y una fila sin variantes siempre necesita precio', () => {
    assert.ok(isFreshPrice(stored, now.getTime()))
    assert.ok(!isFreshPrice({ ...stored, updated_at: '2026-12-22T11:00:00Z' }, now.getTime()))
    assert.ok(!isFreshPrice({ ...stored, variants_pricing: null }, now.getTime()))
    assert.ok(!isFreshPrice(undefined, now.getTime()))
  })
})

describe('priceRow', () => {
  it('usa el precio de TCGCSV y calcula los niveles en MXN', () => {
    const row = priceRow(card, [quote], noImages, stored, fx, now)
    assert.equal(row?.tcg_usd, 10)
    assert.equal(row?.base_en_mxn, 200)
    assert.equal(row?.latam_mxn, 170)
    assert.equal(row?.image_url, card.imageUrl)
    assert.equal((row?.variants_pricing as { source: string }).source, 'tcgcsv')
  })

  it('sin TCGCSV cae en TCGdex, y sin ninguno conserva lo guardado', () => {
    assert.equal(priceRow(card, [], noImages, stored, fx, now)?.tcg_usd, 1)
    const bare = { ...card, variants: [] }
    assert.equal(priceRow(bare, [], noImages, stored, fx, now), null)
    const row = priceRow(bare, [], noImages, undefined, fx, now)
    assert.equal(row?.tcg_usd, null)
    assert.ok(isFreshPrice(row as StoredPrice, now.getTime()))
  })
})

describe('resolveCard', () => {
  it('lee la carta japonesa en japonés y conserva su id', async () => {
    const urls: string[] = []
    const result = await resolveCard('ja:SV2a-025', async (url) => {
      urls.push(url)
      return { name: 'ピカチュウ', localId: '025', rarity: 'C', set: { name: 'ポケモンカード151' } }
    })
    assert.deepEqual(urls, ['https://api.tcgdex.net/v2/ja/cards/SV2a-025'])
    assert.equal(result?.cardId, 'ja:SV2a-025')
    assert.equal(result?.nameEn, 'Pikachu')
    assert.equal(result?.setId, 'SV2a')
  })

  it('null si no existe o es de Pocket, y error si la fuente falla', async () => {
    assert.equal(await resolveCard('nope-1', async () => null), null)
    assert.equal(await resolveCard('A1-001', async () => ({ name: 'x' })), null)
    await assert.rejects(resolveCard('base1-4', async () => Promise.reject(new Error('tcgdex 500'))))
  })
})
