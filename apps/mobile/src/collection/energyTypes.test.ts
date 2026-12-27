import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { categoryLabel, energyTypes, formatCardEffectText, stageLabel, translateCardName } from '../../../../packages/shared/src/text/cardEffectText.ts'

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

  it('TIPO y ETAPA salen en español', () => {
    assert.deepEqual(energyTypes(['Grass', 'Fire', 'Water'], 'ES-LATAM'), ['Planta', 'Fuego', 'Agua'])
    assert.equal(stageLabel('Basic', 'ES-LATAM'), 'Básico')
    assert.equal(stageLabel('Stage 1', 'ES-LATAM'), 'Fase 1')
    assert.equal(stageLabel('Stage 2', 'ES-LATAM'), 'Fase 2')
    assert.equal(stageLabel('VMAX', 'ES-LATAM'), 'VMAX')
    assert.equal(stageLabel('EX', 'ES-LATAM'), 'EX')
  })

  it('aunque la carta esté en EN, TIPO, ETAPA y CATEGORÍA de la ficha salen en español', () => {
    assert.deepEqual(energyTypes(['Lightning'], 'ES-LATAM'), ['Rayo'])
    assert.equal(stageLabel('Basic', 'ES-LATAM'), 'Básico')
    assert.equal(categoryLabel('Pokemon', 'ES-LATAM'), 'Pokémon')
    assert.equal(formatCardEffectText('Does 30 damage. {L}', 'EN'), 'Does 30 damage. [Lightning]')
    assert.doesNotMatch(formatCardEffectText('Does 30 damage. {L}', 'EN'), /Rayo/)
  })

  it('el texto del ataque nunca dice «Energías Fire»', () => {
    const text = formatCardEffectText('Descarta 2 Energías Fire de este Pokémon.', 'ES-LATAM')
    assert.doesNotMatch(text, /Fire/)
  })

  it('traduce Grass dentro del nombre mixto de una Energía', () => {
    assert.equal(translateCardName('Energía Grass Creciente', 'ES-LATAM'), 'Energía Planta Creciente')
    assert.equal(translateCardName('Energía Grass Creciente', 'EN'), 'Energía Grass Creciente')
  })
})
