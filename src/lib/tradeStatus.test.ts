import assert from 'node:assert/strict'
import test from 'node:test'
import { formatMxn } from './currency'
import { cashAlreadyBalances, isFairTrade, tradeShare, tradeStatusText } from '../../packages/shared/src/trade/tradeStatus.ts'

test('Cambios vacío $0 vs $0 no es trato justo y no pinta barra', () => {
  assert.equal(isFairTrade(0, 0, 0), false)
  assert.equal(tradeShare(0, 0), null)
  assert.equal(tradeStatusText(0, 0, formatMxn), 'Agrega cartas para ver el balance')
})

test('Cambios $2 vs $0 pide el faltante y llena la barra', () => {
  assert.equal(isFairTrade(-2, 2, 0), false)
  assert.deepEqual(tradeShare(2, 0), { give: 100, receive: 0 })
  assert.equal(tradeStatusText(2, 0, formatMxn), 'Faltan MX$ 2.00 del otro lado')
  assert.equal(tradeStatusText(0, 2, formatMxn), 'Faltan MX$ 2.00 de tu lado')
})

test('una diferencia grande conserva un mínimo visual y un solo formato de moneda', () => {
  const share = tradeShare(2, 1000)
  assert.ok(share)
  assert.ok(share.give >= 2.5)
  assert.equal(tradeStatusText(2, 1000, formatMxn), 'Te faltan MX$ 998')
  assert.equal(cashAlreadyBalances(1000, 1000, 0, 998), true)
})
