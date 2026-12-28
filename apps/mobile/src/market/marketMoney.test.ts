import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatMarketPrice, formatMxn } from '../../../../packages/shared/src/pricing/currency.ts'

describe('formato de moneda en Mercado y detalle de tienda', () => {
  it('el precio principal lleva espacio, comas y sin centavos', () => {
    assert.equal(formatMarketPrice(4900), 'MX$ 4,900')
    assert.equal(formatMarketPrice(958.4), 'MX$ 958')
    assert.equal(formatMarketPrice(null), 'Sin precio')
  })

  it('el precio por sobre sigue la misma regla', () => {
    assert.equal(formatMxn(105.4), 'MX$ 105')
    assert.equal(formatMxn(8.5), 'MX$ 8.50')
    assert.equal(formatMarketPrice(1.53), 'MX$ 1.53')
  })
})
