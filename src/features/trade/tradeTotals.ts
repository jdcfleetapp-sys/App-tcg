import type { TradeLine } from '../../context/TradeContext'

export function peso(value: number): number {
  return Math.round(value)
}

export function tradeCardTotal(lines: Pick<TradeLine, 'intercambio' | 'quantity'>[], percent: number): number {
  const cards = lines.reduce((sum, line) => sum + peso(line.intercambio ?? 0) * line.quantity, 0)
  return peso((cards * percent) / 100)
}

export function tradeSideTotal(
  lines: Pick<TradeLine, 'intercambio' | 'quantity'>[],
  percent: number,
  cashMxn: number,
): number {
  return tradeCardTotal(lines, percent) + peso(cashMxn)
}
