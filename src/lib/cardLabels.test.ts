import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { collectorLabel } from './collectorNumber'
import { rarityLabel } from './rarity'
import { storeSlugFromPath } from './storePath'

describe('etiquetas de carta', () => {
  it('oculta los números de relleno y conserva los reales', () => {
    for (const value of ['NA', 'N/A', 'NA/NA', 'na/na', 'NaN/NaN', 'NA/188', '', null, undefined]) assert.equal(collectorLabel(value), '')
    for (const value of ['3/188', 'XY96', 'N1/N12', 'TG01/TG30', 'A/28', '!/28', '001', 'NAT01']) assert.equal(collectorLabel(value), value)
  })

  it('unifica rarezas solo en ES-LATAM', () => {
    assert.equal(rarityLabel('Common', 'ES-LATAM'), 'Común')
    assert.equal(rarityLabel('Uncommon', 'ES-LATAM'), 'Infrecuente')
    assert.equal(rarityLabel('Special illustration rare', 'ES-LATAM'), rarityLabel('Rara Ilustración Especial', 'ES-LATAM'))
    assert.equal(rarityLabel('None', 'ES-LATAM'), '')
    assert.equal(rarityLabel('Common', 'EN'), 'Common')
  })

  it('reconoce la ruta de una tienda', () => {
    assert.equal(storeSlugFromPath('/tienda/draco-store'), 'draco-store')
    assert.equal(storeSlugFromPath('/tienda/draco-store/'), 'draco-store')
    assert.equal(storeSlugFromPath('/tienda'), null)
    assert.equal(storeSlugFromPath('/explorar'), null)
  })
})
