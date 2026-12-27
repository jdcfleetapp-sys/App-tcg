import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inferSealedLanguage } from '../../../../packages/shared/src/market/sealedLanguage.ts'

describe('idioma de producto sellado', () => {
  it('marca títulos con español e inglés como Mixto EN/ES', () => {
    assert.equal(inferSealedLanguage('Español + Booster Bundle en Inglés', 'ES-LATAM'), 'Mixto EN/ES')
    assert.equal(inferSealedLanguage('Lote mixto EN/ES Elite Trainer Box', 'ES-LATAM'), 'Mixto EN/ES')
  })

  it('no confunde un título solo en español con un lote mixto', () => {
    assert.equal(inferSealedLanguage('Booster en español', 'ES-LATAM'), 'ES-LATAM')
    assert.equal(inferSealedLanguage('Caja de sobres Escarlata', 'ES-LATAM'), 'ES-LATAM')
  })
})
