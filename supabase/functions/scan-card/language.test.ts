import assert from 'node:assert/strict'
import { test } from 'node:test'
import { provenLanguage } from './language.ts'

test('un nombre universal no prueba el idioma', () => {
  for (const text of [undefined, null, '', 'Meowth', 'MEOWTH 113/161', 'Pokémon', 'unknown']) {
    assert.equal(provenLanguage('EN', text, 'Meowth'), null, String(text))
  }
  assert.equal(provenLanguage('EN', 'Mew ex', 'Mew ex'), null)
})

test('una palabra impresa sí, y corrige un idioma mal deducido', () => {
  assert.equal(provenLanguage('ES-LATAM', 'Debilidad', 'Meowth'), 'ES-LATAM')
  assert.equal(provenLanguage('EN', 'Weakness', 'Meowth'), 'EN')
  assert.equal(provenLanguage('EN', 'Este ataque hace 20 puntos de daño', 'Eevee'), 'ES-LATAM')
  assert.equal(provenLanguage('ES-LATAM', 'Flip a coin', 'Eevee'), 'EN')
  assert.equal(provenLanguage('ES-LATAM', 'Placaje', 'Eevee'), 'ES-LATAM')
  assert.equal(provenLanguage(null, 'PS 70', 'Eevee'), 'ES-LATAM')
})

test('una japonesa se conserva', () => {
  assert.equal(provenLanguage('JP', null, 'Pikachu'), 'JP')
})
