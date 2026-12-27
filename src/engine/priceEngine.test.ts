import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { calculateCardPrices, latamFactorForRarity, storedLatamMxn } from './priceEngine'

const rates = { usdToMxn: 20, eurToMxn: 21.5 }

describe('calculateCardPrices', () => {
  it('EN usa TCGplayer y ES-LATAM mezcla 60/40 con techo cuando hay ambos precios', () => {
    const shared = {
      tcgUsd: 10,
      cmEur: 8,
      ...rates,
      rarity: 'Rare',
      condition: 'NM' as const,
    }
    const en = calculateCardPrices({ ...shared, language: 'EN' })
    const es = calculateCardPrices({ ...shared, language: 'ES-LATAM' })

    assert.equal(en.baseEnMxn, 200)
    assert.equal(en.latamMxn, 180)
    assert.equal(en.confidence, 'Referencia Híbrida')
    assert.equal(en.intercambio, 200)
    assert.equal(en.efectivo, 170)
    assert.equal(en.tienda, 230)

    assert.equal(es.intercambio, 180)
    assert.equal(es.efectivo, 153)
    assert.equal(es.tienda, 207)
    assert.equal(es.confidence, 'Referencia Híbrida')
  })

  it('ES-LATAM queda entre 55 % y 90 % de EN cuando hay ambos precios', () => {
    // Tasas en 1: los montos ya están en pesos.
    const latam = (usdMxn: number, eurMxn: number) =>
      calculateCardPrices({ tcgUsd: usdMxn, cmEur: eurMxn, usdToMxn: 1, eurToMxn: 1, rarity: 'Rare', condition: 'NM', language: 'ES-LATAM' })
    // Zinnia's Trust 131/103: salía en 75 con EN en 54.
    assert.equal(latam(54, 89).intercambio, 49)
    assert.equal(latam(54, 89).baseEnMxn, 54)
    assert.equal(latam(100, 1).intercambio, 55)
    // Dentro de los límites, la mezcla no cambia.
    assert.equal(latam(100, 60).intercambio, 76)
    assert.equal(latam(100, 100_000).intercambio, 90)
  })

  it('acota al leer los precios guardados antes del techo, sin tocar los de una sola fuente', () => {
    assert.equal(storedLatamMxn(100, 139), 90)
    assert.equal(Math.round(storedLatamMxn(100, 20)!), 55)
    assert.equal(storedLatamMxn(100, 80), 80)
    assert.equal(storedLatamMxn(172, 172), 172)
    assert.equal(storedLatamMxn(null, 50), 50)
    assert.equal(storedLatamMxn(50, null), 50)
  })

  it('JP usa el market USD igual que EN', () => {
    const shared = {
      tcgUsd: 10,
      cmEur: 8,
      ...rates,
      rarity: 'Rare',
      condition: 'NM' as const,
    }
    const jp = calculateCardPrices({ ...shared, language: 'JP' })
    const en = calculateCardPrices({ ...shared, language: 'EN' })
    assert.equal(jp.intercambio, en.intercambio)
    assert.equal(jp.efectivo, en.efectivo)
    assert.equal(jp.tienda, en.tienda)
  })

  it('aplica NM, LP y MP sobre el precio del idioma', () => {
    const shared = {
      tcgUsd: 10,
      cmEur: null,
      ...rates,
      rarity: 'Rare',
      language: 'EN' as const,
    }
    const nm = calculateCardPrices({ ...shared, condition: 'NM' })
    const lp = calculateCardPrices({ ...shared, condition: 'LP' })
    const mp = calculateCardPrices({ ...shared, condition: 'MP' })

    assert.equal(nm.intercambio, 200)
    assert.equal(nm.efectivo, 170)
    assert.equal(lp.intercambio, 170)
    assert.equal(lp.efectivo, 145)
    assert.equal(lp.tienda, 196)
    assert.equal(mp.intercambio, 140)
    assert.equal(mp.efectivo, 119)
    assert.equal(mp.tienda, 161)
  })

  it('HP y DMG usan 0.50 y 0.30', () => {
    const shared = {
      tcgUsd: 10,
      cmEur: null,
      ...rates,
      rarity: 'Rare',
      language: 'EN' as const,
    }
    assert.equal(calculateCardPrices({ ...shared, condition: 'HP' }).intercambio, 100)
    assert.equal(calculateCardPrices({ ...shared, condition: 'DMG' }).intercambio, 60)
  })

  it('solo TCGplayer aplica 0.85 o 0.80 según rareza y marca Estimado ES', () => {
    const shared = {
      tcgUsd: 10,
      cmEur: null,
      ...rates,
      condition: 'NM' as const,
      language: 'ES-LATAM' as const,
    }
    const rare = calculateCardPrices({ ...shared, rarity: 'Special Illustration Rare' })
    const common = calculateCardPrices({ ...shared, rarity: 'Common' })
    const spanish = calculateCardPrices({ ...shared, rarity: 'Común' })

    assert.equal(latamFactorForRarity('Special Illustration Rare'), 0.85)
    assert.equal(latamFactorForRarity('Illustration Rare'), 0.85)
    assert.equal(latamFactorForRarity('Ultra Rare'), 0.85)
    assert.equal(latamFactorForRarity('Hyper Rare'), 0.85)
    assert.equal(latamFactorForRarity('Ace Spec'), 0.85)
    assert.equal(latamFactorForRarity('Full Art'), 0.85)
    assert.equal(latamFactorForRarity('Uncommon'), 0.8)
    assert.equal(latamFactorForRarity('Infrecuente'), 0.8)

    assert.equal(rare.latamMxn, 170)
    assert.equal(rare.intercambio, 170)
    assert.equal(rare.confidence, 'Estimado ES')
    assert.equal(common.latamMxn, 160)
    assert.equal(common.intercambio, 160)
    assert.equal(spanish.intercambio, 160)
    assert.equal(common.baseEnMxn, 200)
  })

  it('solo Cardmarket copia el euro a ambos bases', () => {
    const quote = calculateCardPrices({
      tcgUsd: null,
      cmEur: 8,
      ...rates,
      rarity: 'Rare',
      condition: 'NM',
      language: 'ES-LATAM',
    })
    assert.equal(quote.baseEnMxn, 172)
    assert.equal(quote.latamMxn, 172)
    assert.equal(quote.confidence, 'Estimado ES')
    assert.equal(quote.intercambio, 172)
  })

  it('sin precios no inventa un número', () => {
    const quote = calculateCardPrices({
      tcgUsd: null,
      cmEur: 0,
      rarity: 'Rare',
      condition: 'LP',
      language: 'EN',
    })
    assert.deepEqual(quote, {
      baseEnMxn: null,
      latamMxn: null,
      confidence: null,
      intercambio: null,
      efectivo: null,
      tienda: null,
    })
  })

  it('usa el tipo de cambio de respaldo si no le pasan uno', () => {
    const quote = calculateCardPrices({
      tcgUsd: 1,
      cmEur: null,
      rarity: 'Rare',
      condition: 'NM',
      language: 'EN',
    })
    assert.equal(quote.intercambio, 20)
  })

  it('bajo MX$ 20 conserva centavos en Mercado, Trato y Precio en tienda', () => {
    const quote = calculateCardPrices({
      tcgUsd: 0.078,
      cmEur: null,
      usdToMxn: 20,
      rarity: 'Rare',
      condition: 'NM',
      language: 'EN',
    })
    assert.equal(quote.intercambio, 1.56)
    assert.equal(quote.efectivo, 1.33)
    assert.equal(quote.tienda, 1.79)
  })
})
