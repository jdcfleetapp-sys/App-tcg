import assert from 'node:assert/strict'
import test from 'node:test'
import { quoteLanguage } from '../../packages/shared/src/catalog/sets.ts'
import { calculateCardPrices } from '../engine/priceEngine'
import { stageLabel } from '../../packages/shared/src/text/cardEffectText.ts'

test('sin edición en español, ES-LATAM cotiza como EN', () => {
  assert.equal(quoteLanguage('ES-LATAM', false), 'EN')
  assert.equal(quoteLanguage('ES-LATAM', true), 'ES-LATAM')
  assert.equal(quoteLanguage('EN', false), 'EN')
})

test('Zubat de Neo Revelation: Destacadas y ficha dan MX$ 13 en ES-LATAM', () => {
  const language = quoteLanguage('ES-LATAM', false)
  const quote = {
    tcgUsd: 0.65,
    marketUsd: 0.65,
    cmEur: null,
    usdToMxn: 20,
    eurToMxn: 21.5,
    rarity: 'Common',
    condition: 'NM' as const,
    language,
  }
  const featured = calculateCardPrices(quote).intercambio
  const sheet = calculateCardPrices(quote).intercambio
  assert.equal(featured, 13)
  assert.equal(sheet, 13)
  assert.notEqual(calculateCardPrices({ ...quote, language: 'ES-LATAM' }).intercambio, 13)
})

test('TIPO y ETAPA salen en español', () => {
  assert.equal(stageLabel('Basic', 'ES-LATAM'), 'Básico')
  assert.equal(stageLabel('Stage 1', 'ES-LATAM'), 'Fase 1')
  assert.equal(stageLabel('Stage 2', 'ES-LATAM'), 'Fase 2')
  assert.equal(stageLabel('VMAX', 'ES-LATAM'), 'VMAX')
  assert.equal(stageLabel('Basic', 'EN'), 'Basic')
})
