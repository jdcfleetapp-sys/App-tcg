import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  canonicalVariantId,
  declaredVariantIds,
  extractVariantPrices,
  mergeMarketPrices,
  nameWithVariant,
  parseStoredVariants,
  preferredVariant,
  resolveVariant,
  resolveVariantId,
  variantLabel,
} from './cardVariants'

describe('extractVariantPrices', () => {
  it('separa normal y reverse y no duplica variants_detailed', () => {
    const variants = extractVariantPrices(
      {
        pricing: {
          tcgplayer: {
            unit: 'USD',
            normal: { marketPrice: 0.11, midPrice: 0.16 },
            'reverse-holofoil': { marketPrice: 0.3, midPrice: 0.32 },
          },
          cardmarket: { trend: 0.04, avg: 0.03, low: 0.02, 'trend-holo': 0.56 },
        },
        variants_detailed: [{ pricing: { tcgplayer: { normal: { marketPrice: 9 } } } }],
      },
      null,
    )

    assert.deepEqual(variants, [
      { id: 'normal', tcgUsd: 0.11, cmEur: 0.04 },
      { id: 'reverse-holofoil', tcgUsd: 0.3, cmEur: 0.56 },
    ])
    assert.equal(preferredVariant(variants)?.id, 'normal')
    assert.equal(variantLabel('reverse-holofoil'), 'Reverse Holo')
  })

  it('usa el precio holo de Cardmarket solo en acabados holo', () => {
    const variants = extractVariantPrices(
      {
        pricing: {
          tcgplayer: { holofoil: { marketPrice: 12 } },
          cardmarket: { trend: 1, 'trend-holo': 8 },
        },
      },
      null,
    )

    assert.deepEqual(variants, [{ id: 'holofoil', tcgUsd: 12, cmEur: 8 }])
    assert.equal(preferredVariant(variants)?.id, 'holofoil')
  })

  it('con solo Cardmarket deja una variante normal', () => {
    const variants = extractVariantPrices({ pricing: { cardmarket: { avg: 2 } } }, null)
    assert.deepEqual(variants, [{ id: 'normal', tcgUsd: null, cmEur: 2 }])
  })

  it('separa normal y holo cuando Cardmarket trae los dos precios', () => {
    const variants = extractVariantPrices(
      { pricing: { cardmarket: { trend: 1, avg7: 9, 'trend-holo': 4, 'avg30-holo': 8 } } },
      null,
    )
    assert.deepEqual(variants, [
      { id: 'normal', tcgUsd: null, cmEur: 1 },
      { id: 'holofoil', tcgUsd: null, cmEur: 4 },
    ])
  })

  it('normaliza las llaves de acabado a etiquetas en español', () => {
    assert.equal(canonicalVariantId('reverse'), 'reverse-holofoil')
    assert.equal(canonicalVariantId('reverse-holofoil'), 'reverse-holofoil')
    assert.equal(canonicalVariantId('1st-edition-holofoil'), '1stEditionHolofoil')
    assert.equal(canonicalVariantId('1stEditionHolofoil'), '1stEditionHolofoil')
    assert.equal(canonicalVariantId('unlimited-holofoil'), 'unlimitedHolofoil')
    assert.equal(canonicalVariantId('unlimitedHolofoil'), 'unlimitedHolofoil')
    assert.equal(variantLabel('normal'), 'Normal')
    assert.equal(variantLabel('holofoil'), 'Holo')
    assert.equal(variantLabel('1stEditionHolofoil'), '1ª Edición Holo')
    assert.equal(variantLabel('unlimitedHolofoil'), 'Ilimitada Holo')
  })

  it('declara los acabados de TCGdex aunque solo uno traiga precio', () => {
    const source = {
      variants: { firstEdition: true, holo: true, normal: false, reverse: false, wPromo: false },
      pricing: {
        tcgplayer: { holofoil: { marketPrice: 991.32 } },
        cardmarket: { trend: 228.19, 'trend-holo': 123.63 },
      },
    }
    assert.deepEqual(extractVariantPrices(source, null), [{ id: 'holofoil', tcgUsd: 991.32, cmEur: 123.63 }])
    assert.deepEqual(declaredVariantIds(source, null), ['holofoil', '1stEditionHolofoil'])
  })

  it('cotiza normal y reverse de una carta moderna por separado', () => {
    const source = {
      variants: { firstEdition: false, holo: false, normal: true, reverse: true },
      pricing: {
        tcgplayer: {
          normal: { marketPrice: 0.3 },
          'reverse-holofoil': { marketPrice: 0.79 },
        },
        cardmarket: { trend: 0.17, 'trend-holo': 0.78 },
      },
    }
    assert.deepEqual(extractVariantPrices(source, null), [
      { id: 'normal', tcgUsd: 0.3, cmEur: 0.17 },
      { id: 'reverse-holofoil', tcgUsd: 0.79, cmEur: 0.78 },
    ])
    assert.equal(declaredVariantIds(source, null).length, 2)
  })

  it('reconoce un mapa guardado y trata null como caché viejo', () => {
    assert.equal(parseStoredVariants(null), null)
    const stored = parseStoredVariants({
      declared: ['holofoil'],
      variants: { holofoil: { label: 'Holo', tcgUsd: 10, cmEur: 8, intercambio: 100 } },
    })
    assert.deepEqual(stored, {
      declared: ['holofoil'],
      variants: [{ id: 'holofoil', tcgUsd: 10, cmEur: 8 }],
    })
  })

  it('usa el idioma español si el inglés no trae precio', () => {
    const variants = extractVariantPrices(
      { pricing: { tcgplayer: { normal: { marketPrice: 0 } } } },
      { pricing: { tcgplayer: { normal: { midPrice: 1.5 } } } },
    )
    assert.deepEqual(variants, [{ id: 'normal', tcgUsd: 1.5, cmEur: null }])
  })
})

describe('precio propio por variante', () => {
  const normal = { id: 'normal', tcgUsd: 1, cmEur: null }
  const holo = { id: 'holofoil', tcgUsd: 5, cmEur: null }
  const reverse = { id: 'reverse-holofoil', tcgUsd: null, cmEur: null }

  it('no copia el precio de otra variante', () => {
    assert.equal(resolveVariant('reverse-holofoil', [normal, reverse])?.tcgUsd, null)
    assert.equal(resolveVariant('reverse-holofoil', [normal]), null)
    assert.equal(resolveVariantId('reverse-holofoil', [normal]), 'reverse-holofoil')
  })

  it('lleva un registro viejo en normal a la variante base si la carta no tiene Normal', () => {
    assert.equal(resolveVariantId('normal', [holo, reverse]), 'holofoil')
    assert.equal(resolveVariantId('normal', [normal, holo]), 'normal')
    assert.equal(resolveVariantId('', []), 'normal')
  })

  it('reconoce la misma impresión con otro nombre', () => {
    assert.equal(resolveVariantId('holofoil', [{ id: 'unlimitedHolofoil', tcgUsd: 9, cmEur: null }]), 'unlimitedHolofoil')
  })

  it('la base es la primera variante con precio', () => {
    assert.equal(preferredVariant([{ ...normal, tcgUsd: null }, holo])?.id, 'holofoil')
  })

  it('reparte los EUR de Cardmarket sin repetirlos', () => {
    const rows = extractVariantPrices(
      {
        pricing: {
          tcgplayer: { holofoil: { marketPrice: 5 }, 'reverse-holofoil': { marketPrice: 3 } },
          cardmarket: { trend: 4, 'trend-holo': 2 },
        },
      },
      null,
    )
    assert.deepEqual(rows, [
      { id: 'holofoil', tcgUsd: 5, cmEur: 4 },
      { id: 'reverse-holofoil', tcgUsd: 3, cmEur: 2 },
    ])
    const first = mergeMarketPrices(
      [{ id: 'unlimitedHolofoil', tcgUsd: 300 }, { id: '1stEditionHolofoil', tcgUsd: 9000 }],
      [{ id: 'holofoil', tcgUsd: 300, cmEur: 200 }],
    )
    assert.deepEqual(first.map((row) => row.cmEur), [200, null])
  })

  it('escribe la variante junto al nombre y deja limpio el registro sin variante', () => {
    assert.equal(nameWithVariant('Squirtle', 'reverse-holofoil'), 'Squirtle · Reverse Holo')
    assert.equal(nameWithVariant('Squirtle', 'normal'), 'Squirtle')
    assert.equal(nameWithVariant('Squirtle', null), 'Squirtle')
  })
})
