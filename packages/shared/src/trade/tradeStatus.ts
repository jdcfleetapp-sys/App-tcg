/** Estado visible de la calculadora de Cambios. Los montos vienen exactos; `money` los redondea. */

export type TradeStatusKind = 'empty' | 'uneven' | 'fair'

export type TradeShare = {
  give: number
  receive: number
}

const VISUAL_MIN = 2.5

export function isEmptyTrade(give: number, receive: number): boolean {
  return give <= 0 && receive <= 0
}

export function isOneSidedTrade(give: number, receive: number): boolean {
  return (give <= 0 && receive > 0) || (receive <= 0 && give > 0)
}

/** Un trato vacío o de un solo lado nunca es justo, aunque la diferencia sea chica. */
export function isFairTrade(diff: number, give: number, receive: number): boolean {
  if (isEmptyTrade(give, receive) || isOneSidedTrade(give, receive)) return false
  const gap = Math.abs(diff)
  const larger = Math.max(Math.abs(give), Math.abs(receive))
  return gap <= 20 || (larger > 0 && gap <= larger * 0.05)
}

/** Porcentaje de cada lado. Vacío no tiene barra. Un lado > 0 nunca baja de 2.5 % visual. */
export function tradeShare(give: number, receive: number): TradeShare | null {
  const left = Math.max(give, 0)
  const right = Math.max(receive, 0)
  const total = left + right
  if (total <= 0) return null
  let giveShare = (left / total) * 100
  if (left > 0 && giveShare < VISUAL_MIN) giveShare = VISUAL_MIN
  if (right > 0 && 100 - giveShare < VISUAL_MIN) giveShare = 100 - VISUAL_MIN
  return { give: giveShare, receive: 100 - giveShare }
}

export function tradeStatusKind(give: number, receive: number): TradeStatusKind {
  if (isEmptyTrade(give, receive)) return 'empty'
  return isFairTrade(receive - give, give, receive) ? 'fair' : 'uneven'
}

/**
 * Texto del balance. `money` ya formatea la moneda (`MX$ 2`), sin código extra.
 * `$0 vs $0` pide cartas. `$2 vs $0` dice de qué lado faltan.
 */
export function tradeStatusText(
  give: number,
  receive: number,
  money: (mxn: number) => string,
): string {
  if (isEmptyTrade(give, receive)) return 'Agrega cartas para ver el balance'
  const gap = Math.abs(receive - give)
  if (give <= 0 && receive > 0) return `Faltan ${money(gap)} de tu lado`
  if (receive <= 0 && give > 0) return `Faltan ${money(gap)} del otro lado`
  if (isFairTrade(receive - give, give, receive)) return 'Trato justo'
  if (receive > give) return `Te faltan ${money(gap)}`
  return `Faltan ${money(gap)} del otro lado`
}

/** El efectivo ya igualó el trato, o no hay nada que igualar. */
export function cashAlreadyBalances(give: number, receive: number, giveCash: number, receiveCash: number): boolean {
  if (isEmptyTrade(give, receive)) return true
  if (isFairTrade(receive - give, give, receive)) return true
  return (giveCash > 0 || receiveCash > 0) && Math.abs(receive - give) < 1
}
