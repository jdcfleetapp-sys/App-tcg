import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { tradeBalance, tradeCardTotal, tradeSideTotal } from '../../../../packages/shared/src/trade/tradeTotals.ts'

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
})
