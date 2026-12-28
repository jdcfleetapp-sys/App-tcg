/** Totales de Cambios, en la web y en la app: suma exacta y porcentaje por lado. Solo se redondea al mostrar. */

export type TradeTotalLine = { intercambio: number | null; quantity: number }

export function tradeCardTotal(lines: TradeTotalLine[], percent: number): number {
  const cards = lines.reduce((sum, line) => sum + (line.intercambio ?? 0) * line.quantity, 0)
  return (cards * percent) / 100
}

export function tradeSideTotal(lines: TradeTotalLine[], percent: number, cashMxn: number): number {
  return tradeCardTotal(lines, percent) + cashMxn
}

export type TradeBalance = {
  giveMarket: number
  receiveMarket: number
  diffMarket: number
  giveCash: number
  receiveCash: number
  diffCash: number
}

/** Mercado al 100 % y Trato / Efectivo al 85 %, con la diferencia Recibo − Doy. */
export function tradeBalance(give: TradeTotalLine[], receive: TradeTotalLine[], cashGive = 0, cashReceive = 0): TradeBalance {
  const giveMarket = tradeSideTotal(give, 100, cashGive)
  const receiveMarket = tradeSideTotal(receive, 100, cashReceive)
  const giveCash = tradeSideTotal(give, 85, cashGive)
  const receiveCash = tradeSideTotal(receive, 85, cashReceive)
  return {
    giveMarket,
    receiveMarket,
    diffMarket: receiveMarket - giveMarket,
    giveCash,
    receiveCash,
    diffCash: receiveCash - giveCash,
  }
}
