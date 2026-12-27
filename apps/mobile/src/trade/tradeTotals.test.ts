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

  it('suma Mercado al 100 % y redondea a peso', () => {
    assert.equal(tradeCardTotal(give, 100), 250)
    assert.equal(tradeSideTotal(give, 100, 20), 270)
  })

  it('calcula Trato / Efectivo al 85 % y la diferencia Recibo − Doy', () => {
    const balance = tradeBalance(give, receive)
    assert.equal(balance.giveMarket, 250)
    assert.equal(balance.receiveMarket, 180)
    assert.equal(balance.diffMarket, -70)
    assert.equal(balance.giveCash, 213)
    assert.equal(balance.receiveCash, 153)
    assert.equal(balance.diffCash, -60)
  })

  it('el vacío y un solo lado no se leen como trato justo', () => {
    assert.equal(isFairTrade(0, 0, 0), false)
    assert.equal(tradeShare(0, 0), null)
    assert.equal(tradeStatusText(0, 0, formatMxn), 'Agrega cartas para ver el balance')
    assert.equal(tradeStatusText(2, 0, formatMxn), 'Faltan MX$ 2 del otro lado')
  })
})
