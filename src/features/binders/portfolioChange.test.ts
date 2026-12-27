import { describe, expect, it } from 'vitest'
import { mexicoDay } from '../../lib/mexicoDay'
import { cardHistoryView, portfolioHistoryView, priceChange } from '../../lib/priceChange'

const day = (ago: number) => {
  const today = mexicoDay()
  const cutoff = new Date(`${today}T12:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - ago)
  return cutoff.toISOString().slice(0, 10)
}
const line = (prices: [ago: number, mxn: number][], quantity = 1) => ({ quantity, points: prices.map(([ago, mxn]) => ({ recordedAt: day(ago), mxn })) })

describe('variación de una carpeta', () => {
  it('una carta sin precio al inicio no cuenta como ganancia', () => {
    const view = portfolioHistoryView([line([[6, 100], [0, 110]]), line([[6, 50], [0, 50]]), line([[1, 900], [0, 900]])], '3M')
    expect(view).toMatchObject({ compared: 2, total: 3 })
    expect(view.points.map((point) => point.mxn)).toEqual([150, 150, 160])
    expect(priceChange(view.points)?.deltaMxn).toBe(10)
  })

  it('una sola carta con historial más viejo no define el periodo de toda la carpeta', () => {
    // Caso real: Base Set, 1 carta desde el 17-dic y 102 desde el 19. Antes daba +515%.
    const view = portfolioHistoryView([line([[8, 47], [6, 47], [0, 47]]), ...Array.from({ length: 102 }, () => line([[6, 2], [0, 2.02]]))], '3M')
    expect(view.compared).toBe(103)
    expect(view.points[0]?.recordedAt).toBe(day(6))
    expect(priceChange(view.points)?.deltaPct).toBeCloseTo(0.81, 1)
  })

  it('un día con pocos registros usa el precio anterior de las demás', () => {
    const view = portfolioHistoryView([line([[4, 10], [3, 11], [0, 12]], 2), line([[4, 30], [0, 30]])], '1M')
    expect(view.points.map((point) => point.mxn)).toEqual([50, 52, 54])
  })

  it('sin dos fechas que comparar no hay variación', () => {
    expect(priceChange(portfolioHistoryView([line([[0, 10]])], '3M').points)).toBeNull()
    expect(priceChange(portfolioHistoryView([], '3M').points)).toBeNull()
  })

  it('el rango mueve el inicio y arrastra el último precio anterior', () => {
    const series = [line([[80, 10], [5, 20], [0, 30]])]
    expect(priceChange(portfolioHistoryView(series, '3M').points)?.deltaMxn).toBe(20)
    expect(priceChange(portfolioHistoryView(series, '1M').points)?.deltaMxn).toBe(10)
  })
})

describe('variación de la ficha', () => {
  it('termina en el precio de hoy, aunque el guardado de hoy sea otro', () => {
    const view = cardHistoryView([{ recordedAt: day(5), mxn: 100 }, { recordedAt: day(0), mxn: 101 }], '3M', 98)
    expect(view.map((point) => point.mxn)).toEqual([100, 98])
    expect(priceChange(view)?.deltaPct).toBeCloseTo(-2)
  })
})
