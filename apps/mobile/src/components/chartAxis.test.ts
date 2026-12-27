import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { printedNumber } from '../../../../packages/shared/src/catalog/collectorNumber.ts'
import { axisPadLeft, labelWidth, tickValues } from '../../../../packages/shared/src/pricing/chartGeometry.ts'
import { formatAxisLabels, formatPortfolioAmount, FX_FALLBACK } from '../../../../packages/shared/src/pricing/currency.ts'

describe('eje Y de las gráficas', () => {
  it('redondea al peso, sin centavos', () => {
    assert.deepEqual(formatAxisLabels(tickValues([8697.6, 8100.25, 7520.4]), 'MXN'), ['MX$ 8,698', 'MX$ 8,109', 'MX$ 7,520'])
  })

  it('compacta desde seis cifras', () => {
    assert.deepEqual(formatAxisLabels([125_400, 1_234_567, 99_999], 'MXN'), ['MX$ 125k', 'MX$ 1.2M', 'MX$ 99,999'])
    assert.deepEqual(formatAxisLabels([3_420_000], 'COP'), ['CO$ 3.4M'])
  })

  it('bajo 20 lleva dos decimales y una etiqueta repetida queda vacía', () => {
    assert.deepEqual(formatAxisLabels([0.5, 0.4, 0.3], 'USD'), ['US$ 0.50', 'US$ 0.40', 'US$ 0.30'])
    assert.deepEqual(formatAxisLabels([41.2, 41.1, 40.4], 'MXN'), ['MX$ 41', '', 'MX$ 40'])
  })

  it('el margen izquierdo crece con la etiqueta más larga y no la recorta', () => {
    const short = axisPadLeft(['MX$ 98'], 9)
    const long = axisPadLeft(['MX$ 8,698', 'MX$ 125k'], 9)
    assert.ok(long > short)
    assert.ok(long >= labelWidth('MX$ 8,698', 9) + 4)
    assert.equal(axisPadLeft([], 9), 24)
  })
})

describe('tooltip táctil de la gráfica', () => {
  it('desde 20 redondea al peso, sin centavos', () => {
    assert.equal(formatPortfolioAmount(36.78, 'MXN', FX_FALLBACK), 'MX$ 37')
    assert.equal(formatPortfolioAmount(19.4, 'MXN', FX_FALLBACK), 'MX$ 19.40')
  })
})

describe('números impresos de promos', () => {
  it('muestran su código sin total', () => {
    assert.equal(printedNumber('SWSH069', 307, 'swshp'), 'SWSH069')
    assert.equal(printedNumber('SM01', 248, 'smp'), 'SM01')
    assert.equal(printedNumber('001', 200, 'svp'), 'SVP001')
  })

  it('las cartas normales y secretas no cambian', () => {
    assert.equal(printedNumber('006', 165, 'sv03.5'), '006/165')
    assert.equal(printedNumber('199', 165, 'sv03.5'), '199/165')
  })
})