import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { energyTypes, formatCardEffectText } from '../../../../packages/shared/src/text/cardEffectText.ts'

describe('tipos de energía en la ficha', () => {
  it('en ES-LATAM traduce los tipos que TCGdex deja en inglés', () => {
    assert.deepEqual(energyTypes(['Fire'], 'ES-LATAM'), ['Fuego'])
    assert.deepEqual(energyTypes(['Water', 'Colorless'], 'ES-LATAM'), ['Agua', 'Incolora'])
  })

  it('lo que ya viene en español se queda igual', () => {
    assert.deepEqual(energyTypes(['Fuego', 'Planta'], 'ES-LATAM'), ['Fuego', 'Planta'])
  })

  it('en EN no cambia nada', () => {
    assert.deepEqual(energyTypes(['Fire'], 'EN'), ['Fire'])
  })

  it('el texto del ataque nunca dice «Energías Fire»', () => {
    const text = formatCardEffectText('Descarta 2 Energías Fire de este Pokémon.', 'ES-LATAM')
    assert.doesNotMatch(text, /Fire/)
  })
})
