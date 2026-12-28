import assert from 'node:assert/strict'
import test from 'node:test'
import { FX_FALLBACK, formatAxisLabels, formatCurrency, formatMarketPrice, formatMxn, formatPercent, formatPortfolioAmount, roundCents, shownAmount, withSign } from './currency'

const mxn = (value: number) => formatCurrency(value, 'MXN', FX_FALLBACK)

test('el signo va antes del símbolo', () => {
  assert.equal(mxn(-2.95), '-MX$ 2.95')
  assert.equal(mxn(-1200), '-MX$ 1,200')
  assert.equal(withSign(-2.95, mxn), '-MX$ 2.95')
  assert.equal(withSign(2.95, mxn), '+MX$ 2.95')
  assert.equal(formatCurrency(-20, 'USD', FX_FALLBACK), '-US$ 1.00')
  assert.equal(formatMxn(1234.5), 'MX$ 1,235')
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
  assert.equal(mxn(19), 'MX$ 19.00')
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

test('regla única: dos decimales bajo 20, enteros desde 20 y el cero sin decimales', () => {
  const formats = [mxn, formatMxn, formatMarketPrice, (value: number) => formatPortfolioAmount(value, 'MXN', FX_FALLBACK)]
  const cases: [number, string][] = [
    [0, 'MX$ 0'],
    [-0, 'MX$ 0'],
    [0.004, 'MX$ 0'],
    [1.53, 'MX$ 1.53'],
    [5, 'MX$ 5.00'],
    [19.95, 'MX$ 19.95'],
    [19.994, 'MX$ 19.99'],
    [19.995, 'MX$ 20'],
    [20, 'MX$ 20'],
    [36.5, 'MX$ 37'],
    [1639.4, 'MX$ 1,639'],
    [-1.5, '-MX$ 1.50'],
    [-37.2, '-MX$ 37'],
    [1234567.89, 'MX$ 1,234,568'],
  ]
  for (const format of formats) for (const [value, text] of cases) assert.equal(format(value), text)
})

test('el umbral de 20 se mide en la moneda activa', () => {
  assert.equal(formatCurrency(200, 'USD', FX_FALLBACK), 'US$ 10.00')
  assert.equal(formatCurrency(1000, 'USD', FX_FALLBACK), 'US$ 50')
  assert.equal(formatCurrency(1, 'COP', FX_FALLBACK), 'CO$ 171')
})

test('deltas con signo siguen la misma regla', () => {
  assert.equal(withSign(1.5, mxn), '+MX$ 1.50')
  assert.equal(withSign(36.6, mxn), '+MX$ 37')
  assert.equal(withSign(-36.6, mxn), '-MX$ 37')
})

test('un total suma exacto y redondea una sola vez', () => {
  const prices = [20.4, 20.4, 20.4]
  assert.equal(mxn(prices.reduce((sum, price) => sum + price, 0)), 'MX$ 61')
  assert.equal(mxn(prices.reduce((sum, price) => sum + Math.round(price), 0)), 'MX$ 60')
})

test('montos para guardar y para sugerir', () => {
  assert.equal(roundCents(1.005), 1.01)
  assert.equal(shownAmount(51.93), 52)
  assert.equal(shownAmount(8.414), 8.41)
  assert.equal(shownAmount(-0.001), 0)
})
