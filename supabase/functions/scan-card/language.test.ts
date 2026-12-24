import assert from 'node:assert/strict'
import { test } from 'node:test'
import { printedLanguage, provenLanguage } from './language.ts'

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

test('PS es español y HP es inglés', () => {
  const read = (hpLabel: unknown, text: unknown = null, language: 'EN' | 'ES-LATAM' | 'JP' | null = null) => printedLanguage({ language, text, name: 'Cherubi', hpLabel })
  assert.deepEqual(read('PS'), { language: 'ES-LATAM', certain: true })
  assert.deepEqual(read(' ps ', null, 'EN'), { language: 'ES-LATAM', certain: true })
  assert.deepEqual(read('HP', 'Weakness', 'EN'), { language: 'EN', certain: true })
  assert.deepEqual(read('HP', 'Weakness', 'ES-LATAM'), { language: 'EN', certain: true })
})

test('HP sin otra palabra en inglés queda dudoso, y el español leído lo corrige', () => {
  const read = (hpLabel: unknown, text: unknown) => printedLanguage({ language: 'EN', text, name: 'Cherubi', hpLabel })
  assert.deepEqual(read('HP', null), { language: 'EN', certain: false })
  assert.deepEqual(read('HP', 'Debilidad'), { language: 'ES-LATAM', certain: true })
  assert.deepEqual(read('PS', 'Weakness'), { language: 'ES-LATAM', certain: false })
  assert.deepEqual(read(null, 'Weakness'), { language: 'EN', certain: null })
  assert.deepEqual(printedLanguage({ language: 'JP', name: 'Pikachu', hpLabel: 'HP' }), { language: 'JP', certain: true })
})
