import assert from 'node:assert/strict'
import test from 'node:test'
import { inferSealedLanguage } from '../../packages/shared/src/market/sealedLanguage.ts'

test('el clasificador de sellado detecta chino y lotes mixtos', () => {
  assert.equal(inferSealedLanguage('Pokemon Chinese Booster Box Simplified CS5', 'ES-LATAM'), 'ZH')
  assert.equal(inferSealedLanguage('Pokémon TCG Simplified Chinese CS5 Booster', 'ES-LATAM'), 'ZH')
  assert.equal(inferSealedLanguage('Lote mixto EN/ES Elite Trainer Box', 'ES-LATAM'), 'Mixto EN/ES')
  assert.equal(inferSealedLanguage('Mixed English and Spanish Booster Bundle', 'ES-LATAM'), 'Mixto EN/ES')
  assert.equal(inferSealedLanguage('Español + Booster Bundle en Inglés', 'ES-LATAM'), 'Mixto EN/ES')
  assert.equal(inferSealedLanguage('Booster en español', 'ES-LATAM'), 'ES-LATAM')
  assert.equal(inferSealedLanguage('Evolving Skies Booster Box', 'EN'), 'EN')
  assert.equal(inferSealedLanguage('Caja de sobres Escarlata', 'ES-LATAM'), 'ES-LATAM')
})
