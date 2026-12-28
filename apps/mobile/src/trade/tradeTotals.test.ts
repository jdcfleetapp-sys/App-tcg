import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { tradeBalance, tradeCardTotal, tradeSideTotal } from '../../../../packages/shared/src/trade/tradeTotals.ts'
import { isFairTrade, tradeShare, tradeStatusText } from '../../../../packages/shared/src/trade/tradeStatus.ts'
import { formatMxn } from '../../../../packages/shared/src/pricing/currency.ts'

describe('totales de Cambios', () => {
  const give = [
    { intercambio: 100, quantity: 2 },
    { intercambio: 50.4, quantity: 1 },
  ]
  const receive = [{ intercambio: 180, quantity: 1 }]

  it('suma Mercado al 100 % sin redondear cada carta', () => {
    assert.equal(tradeCardTotal(give, 100), 250.4)
    assert.equal(tradeSideTotal(give, 100, 20), 270.4)
  })

  it('calcula Trato / Efectivo al 85 % y la diferencia Recibo − Doy', () => {
    const balance = tradeBalance(give, receive)
    assert.equal(balance.giveMarket, 250.4)
    assert.equal(balance.receiveMarket, 180)
    assert.equal(formatMxn(balance.diffMarket), '-MX$ 70')
    assert.equal(formatMxn(balance.giveCash), 'MX$ 213')
    assert.equal(formatMxn(balance.receiveCash), 'MX$ 153')
    assert.equal(formatMxn(balance.diffCash), '-MX$ 60')
  })

  it('tres cartas de 20.40 suman MX$ 61, no MX$ 60', () => {
    assert.equal(formatMxn(tradeCardTotal([{ intercambio: 20.4, quantity: 3 }], 100)), 'MX$ 61')
  })

  it('el vacío y un solo lado no se leen como trato justo', () => {
    assert.equal(isFairTrade(0, 0, 0), false)
    assert.equal(tradeShare(0, 0), null)
    assert.equal(tradeStatusText(0, 0, formatMxn), 'Agrega cartas para ver el balance')
    assert.equal(tradeStatusText(2, 0, formatMxn), 'Faltan MX$ 2.00 del otro lado')
  })
})
