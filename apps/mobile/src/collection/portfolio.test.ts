import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { paidPerformance, sortBinderLines, sumBinderLines, topBinderLines, type PricedBinderLine } from '../../../../packages/shared/src/collection/binderPricing.ts'
import { mexicoDay } from '../../../../packages/shared/src/pricing/mexicoDay.ts'
import { portfolioHistoryView, priceChange } from '../../../../packages/shared/src/pricing/priceChange.ts'

function daysAgo(days: number): string {
  const today = mexicoDay()
  const cutoff = new Date(`${today}T12:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - days)
  return cutoff.toISOString().slice(0, 10)
}

function line(patch: Partial<PricedBinderLine>): PricedBinderLine {
  return {
    id: 'l1',
    cardId: 'sv3-125',
    name: 'Charizard ex',
    setName: 'Obsidian Flames',
    numberLabel: '125/197',
    imageUrl: null,
    language: 'ES-LATAM',
    condition: 'NM',
    variant: 'normal',
    isBaseVariant: true,
    quantity: 1,
    pricePaid: null,
    gradingCompany: null,
    grade: null,
    certNumber: null,
    gradedValueMxn: null,
    gradedAsRaw: false,
    notes: null,
    intercambio: null,
    efectivo: null,
    ...patch,
  }
}

describe('evolución del portafolio', () => {
  it('suma cada carta por sus copias y la variación sale de los mismos puntos', () => {
    const view = portfolioHistoryView(
      [
        { quantity: 2, points: [{ recordedAt: daysAgo(20), mxn: 100 }, { recordedAt: daysAgo(1), mxn: 150 }] },
        { quantity: 1, points: [{ recordedAt: daysAgo(20), mxn: 50 }, { recordedAt: daysAgo(1), mxn: 40 }] },
      ],
      '1M',
    )
    assert.deepEqual(
      view.points.map((point) => point.mxn),
      [250, 340],
    )
    assert.equal(view.compared, 2)
    assert.equal(view.total, 2)
    assert.equal(priceChange(view.points)?.deltaMxn, 90)
  })

  it('una carta sin historial queda fuera de la comparación pero cuenta en el total', () => {
    const view = portfolioHistoryView(
      [
        { quantity: 1, points: [{ recordedAt: daysAgo(10), mxn: 100 }, { recordedAt: daysAgo(2), mxn: 120 }] },
        { quantity: 1, points: [] },
      ],
      '1M',
    )
    assert.equal(view.compared, 1)
    assert.equal(view.total, 2)
  })

  it('lo anterior al rango no entra', () => {
    const view = portfolioHistoryView([{ quantity: 1, points: [{ recordedAt: daysAgo(200), mxn: 10 }, { recordedAt: daysAgo(100), mxn: 20 }] }], '1M')
    assert.deepEqual(view.points, [])
  })
})

describe('KPIs de la carpeta', () => {
  const lines = [
    line({ id: 'a', quantity: 2, intercambio: 100, efectivo: 85, pricePaid: 80 }),
    line({ id: 'b', cardId: 'sv3-1', quantity: 1, intercambio: 300, efectivo: 255 }),
    line({ id: 'c', cardId: 'sv3-2', quantity: 1, intercambio: null, efectivo: null, pricePaid: 50 }),
  ]

  it('Mercado y Trato cuentan todas las copias; Ganancia solo las que tienen costo y precio', () => {
    const totals = sumBinderLines(lines)
    assert.equal(totals.intercambio, 500)
    assert.equal(totals.efectivo, 425)
    assert.equal(totals.quantity, 4)
    assert.equal(totals.balance, 40)
    assert.equal(totals.unpriced, 1)
    const performance = paidPerformance(lines)
    assert.equal(performance.paidMxn, 160)
    assert.equal(performance.gainPct, 25)
  })

  it('sin costos registrados no hay ganancia que mostrar', () => {
    assert.equal(paidPerformance([line({ intercambio: 100 })]).gainMxn, null)
  })

  it('Más valiosas ordena por el valor de todas las copias', () => {
    assert.deepEqual(
      topBinderLines(lines).map((item) => item.id),
      ['b', 'a'],
    )
  })
})

describe('orden de las cartas de una carpeta', () => {
  const lines = [
    { name: 'Pikachu', numberLabel: '025/165', setName: '151', intercambio: 40 },
    { name: 'Bulbasaur', numberLabel: '001/165', setName: '151', intercambio: null },
    { name: 'Mew ex', numberLabel: '205/165', setName: '151', intercambio: 900 },
    { name: 'Charizard', numberLabel: '4/102', setName: 'Base Set', intercambio: 900 },
  ]

  it('por precio: mayor primero, empate por nombre y sin precio al final', () => {
    assert.deepEqual(sortBinderLines(lines, 'precio').map((line) => line.name), ['Charizard', 'Mew ex', 'Pikachu', 'Bulbasaur'])
  })

  it('por nombre', () => {
    assert.deepEqual(sortBinderLines(lines, 'nombre').map((line) => line.name), ['Bulbasaur', 'Charizard', 'Mew ex', 'Pikachu'])
  })

  it('por número dentro de cada expansión, como cifra y no como texto', () => {
    assert.deepEqual(sortBinderLines(lines, 'numero').map((line) => line.numberLabel), ['001/165', '025/165', '205/165', '4/102'])
  })
})