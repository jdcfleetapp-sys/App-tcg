import assert from 'node:assert/strict'
import test from 'node:test'
import { FX_FALLBACK, formatAxisLabels, formatCurrency, formatMxn, formatPercent, formatPortfolioAmount, withSign } from './currency'

const mxn = (value: number) => formatCurrency(value, 'MXN', FX_FALLBACK)

test('el signo va antes del símbolo', () => {
  assert.equal(mxn(-2.95), '-MX$ 2.95')
  assert.equal(mxn(-1200), '-MX$ 1,200')
  assert.equal(withSign(-2.95, mxn), '-MX$ 2.95')
  assert.equal(withSign(2.95, mxn), '+MX$ 2.95')
  assert.equal(formatCurrency(-20, 'USD', FX_FALLBACK), '-US$ 1.00')
  assert.equal(formatMxn(1234.5), 'MX$ 1,234.50')
})

test('un cambio pequeño no se lee como cero, y un cero no lleva signo', () => {
  assert.equal(mxn(-0.3), '-MX$ 0.30')
  assert.match(formatCurrency(-0.004, 'CLP', FX_FALLBACK), /^-CL\$ 0\.20$/)
  assert.equal(withSign(-0.001, mxn), 'MX$ 0')
  assert.equal(withSign(0.001, mxn), 'MX$ 0')
  assert.equal(withSign(0, mxn), 'MX$ 0')
})

test('los enteros siguen sin decimales', () => {
  assert.equal(mxn(283), 'MX$ 283')
  assert.equal(mxn(1401), 'MX$ 1,401')
  assert.equal(formatCurrency(20, 'COP', FX_FALLBACK), 'CO$ 3,420')
})

test('bajo MX$ 20 se conservan dos decimales', () => {
  assert.equal(mxn(1.56), 'MX$ 1.56')
  assert.equal(mxn(1.33), 'MX$ 1.33')
  assert.equal(mxn(1.79), 'MX$ 1.79')
  assert.equal(mxn(19), 'MX$ 19')
})

test('los totales de carpeta redondean desde MX$ 20 y conservan centavos abajo', () => {
  const money = (value: number) => formatPortfolioAmount(value, 'MXN', FX_FALLBACK)
  assert.equal(money(4836.53), 'MX$ 4,837')
  assert.equal(money(4112), 'MX$ 4,112')
  assert.equal(money(8.41), 'MX$ 8.41')
  assert.equal(money(0.81), 'MX$ 0.81')
})

test('porcentaje con un solo formato', () => {
  assert.deepEqual([1.94, -1.94, 0, -0.01].map(formatPercent), ['+1.9%', '-1.9%', '0.0%', '0.0%'])
})

test('el eje de las gráficas va sin centavos y compacto desde seis cifras', () => {
  assert.deepEqual(formatAxisLabels([8697.6, 7520.4], 'MXN'), ['MX$ 8,698', 'MX$ 7,520'])
  assert.deepEqual(formatAxisLabels([125_400, 1_234_567], 'MXN'), ['MX$ 125k', 'MX$ 1.2M'])
})

test('gráfica: precio, variación y eje comparten la regla de centavos', () => {
  const money = (value: number) => formatPortfolioAmount(value, 'MXN', FX_FALLBACK)
  assert.equal(money(41328.66), 'MX$ 41,329')
  assert.equal(withSign(-102.7, money), '-MX$ 103')
  assert.equal(withSign(-588.2, money), '-MX$ 588')
  assert.equal(money(20), 'MX$ 20')
  assert.equal(money(19.996), 'MX$ 20')
  assert.equal(money(19.99), 'MX$ 19.99')
  assert.deepEqual(formatAxisLabels([41328.66, 20.4, 19.5, 0], 'MXN'), ['MX$ 41,329', 'MX$ 20', 'MX$ 19.50', 'MX$ 0'])
  assert.deepEqual(formatAxisLabels([41.3, 41.1, 40.9], 'MXN'), ['MX$ 41', '', ''])
})
