import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { variantLabel } from '../../../../packages/shared/src/pricing/cardVariants.ts'
import { tradeRowDetail } from './tradeRows.ts'

describe('filas de Agregar a Yo doy / Yo recibo', () => {
  it('pone número y expansión antes de condición, idioma y variante', () => {
    assert.equal(
      tradeRowDetail({ numberLabel: '027/128', setName: '30th Celebration', condition: 'NM', language: 'EN', variant: 'holofoil' }),
      `027/128 · 30th Celebration · NM · EN · ${variantLabel('holofoil')}`,
    )
  })

  it('distingue dos cartas con el mismo nombre', () => {
    const same = { condition: 'NM', language: 'ES-LATAM', variant: 'normal' }
    assert.notEqual(tradeRowDetail({ ...same, numberLabel: '025/165', setName: '151' }), tradeRowDetail({ ...same, numberLabel: '173/165', setName: '151' }))
  })

  it('sin número, expansión ni variante no deja separadores sueltos', () => {
    assert.equal(tradeRowDetail({ numberLabel: '', setName: null, condition: 'LP', language: 'JP' }), 'LP · JP')
    assert.equal(tradeRowDetail({ condition: 'NM', language: 'EN', variant: 'normal' }), 'NM · EN')
  })
})
