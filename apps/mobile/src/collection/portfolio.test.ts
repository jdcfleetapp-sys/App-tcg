import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { paidCardsNote, paidPerformance, portfolioChartBase, portfolioChartNote, sortBinderLines, sumBinderLines, topBinderLines, type PricedBinderLine } from '../../../../packages/shared/src/collection/binderPricing.ts'
import { previewFromLines } from '../../../../packages/shared/src/collection/folderPreviews.ts'
import { FX_FALLBACK, formatPercent, formatPortfolioAmount } from '../../../../packages/shared/src/pricing/currency.ts'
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

describe('total de la lista y del detalle', () => {
  const priced = [
    line({ id: 'a', quantity: 2, intercambio: 100.4, efectivo: 85 }),
    line({ id: 'b', cardId: 'sv3-1', quantity: 1, intercambio: 4636.13, efectivo: 3940 }),
  ]

  it('la lista y el interior usan la misma suma de portafolio', () => {
    const preview = previewFromLines(
      [
        { id: 'a', binder_id: 'f1', card_id: 'sv3-125', language: 'ES-LATAM', condition: 'NM', variant: 'normal', quantity: 2, price_paid_mxn: null, grading_company: null, grade: null, cert_number: null, graded_value_mxn: null },
        { id: 'b', binder_id: 'f1', card_id: 'sv3-1', language: 'ES-LATAM', condition: 'NM', variant: 'normal', quantity: 1, price_paid_mxn: null, grading_company: null, grade: null, cert_number: null, graded_value_mxn: null },
      ],
      priced,
      true,
    )
    assert.equal(preview.value, sumBinderLines(priced).intercambio)
    assert.equal(preview.value, 4836.93)
  })

  it('la lista y el detalle de una carpeta muestran el mismo total, sumado antes de redondear', () => {
    const priced = [line({ id: 'a', intercambio: 20.4, quantity: 3 }), line({ id: 'b', cardId: 'b', intercambio: 0.3, quantity: 2 })]
    const money = (value: number) => formatPortfolioAmount(value, 'MXN', FX_FALLBACK)
    assert.equal(money(previewFromLines([], priced, true).value), 'MX$ 62')
    assert.equal(money(sumBinderLines(priced).intercambio), 'MX$ 62')
  })

  it('el porcentaje de ganancia no se redondea a enteros antes de mostrarse', () => {
    const performance = paidPerformance([line({ pricePaid: 300, intercambio: 400 })])
    assert.equal(formatPercent(performance.gainPct ?? 0), '+33.3%')
  })

  it('desde MX$ 20 no hay centavos; bajo 20 se conservan', () => {
    const money = (value: number) => formatPortfolioAmount(value, 'MXN', FX_FALLBACK)
    assert.equal(money(4836.53), 'MX$ 4,837')
    assert.equal(money(4112), 'MX$ 4,112')
    assert.equal(money(8.41), 'MX$ 8.41')
    assert.equal(money(0.81), 'MX$ 0.81')
    assert.equal(money(19.6), 'MX$ 19.60')
  })

  it('el pie de la gráfica aclara registros cuando no coinciden con las cartas de Progreso', () => {
    assert.equal(portfolioChartNote(22, 22, 22), undefined)
    assert.match(portfolioChartNote(20, 23, 22) ?? '', /23 registros \(22 cartas\)/)
    assert.match(portfolioChartNote(20, 22, 22) ?? '', /20 de 22 cartas/)
    assert.equal(portfolioChartBase(20, 23), 'Base comparable: 20 de 23 registros')
    assert.equal(portfolioChartBase(22, 22), undefined)
    assert.equal(paidCardsNote([line({ cardId: 'a', pricePaid: 10 }), line({ cardId: 'b', pricePaid: null })]), 'En 1 carta con costo')
  })
})