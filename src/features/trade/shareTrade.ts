import { formatPortfolioAmount } from '../../lib/currency'
import type { DisplayCurrency } from '../../engine/priceEngine'
import { nameWithVariant } from '../../services/cardVariants'
import { peekFxRates, type FxRates } from '../../services/fx'
import type { ClosedTrade, ClosedTradeItem } from '../../services/trades'

function bothCurrencies(mxn: number, currency: DisplayCurrency, fx: FxRates): string {
  const active = formatPortfolioAmount(mxn, currency, fx)
  if (currency === 'MXN') return `${active} / ${formatPortfolioAmount(mxn, 'USD', fx)}`
  return `${active} / ${formatPortfolioAmount(mxn, 'MXN', fx)}`
}

function itemLine(item: ClosedTradeItem, currency: DisplayCurrency, fx: FxRates): string {
  const setName = item.setName ? ` (${item.setName})` : ''
  const price = item.unitValueMxn > 0 ? formatPortfolioAmount(item.unitValueMxn, currency, fx) : 'sin precio'
  return `• ${item.quantity}× ${nameWithVariant(item.cardName, item.variant)}${setName} · ${item.condition} · ${item.language} · ${price}`
}

/** Parte un renglón para que quepa en `maxWidth`; la continuación va con sangría. */
export function wrapLine(line: string, maxWidth: number, measure: (text: string) => number): string[] {
  const rows: string[] = []
  let row = ''
  for (const word of line.split(' ')) {
    const next = row ? `${row} ${word}` : word
    if (row.trim() && measure(next) > maxWidth) {
      rows.push(row)
      row = `   ${word}`
    } else row = next
  }
  rows.push(row)
  return rows
}

function cashLine(mxn: number, currency: DisplayCurrency, fx: FxRates): string {
  if (mxn === 0) return 'Efectivo: sin diferencia'
  if (mxn > 0) return `Efectivo: yo recibo ${bothCurrencies(mxn, currency, fx)}`
  return `Efectivo: yo doy ${bothCurrencies(Math.abs(mxn), currency, fx)}`
}

export function tradeShareLines(trade: ClosedTrade, usdToMxn: number): string[] {
  const base = peekFxRates()
  const fx = { ...base, usdToMxn, usdRates: { ...base.usdRates, MXN: usdToMxn } }
  const currency = trade.currencyDisplay
  const when = new Date(trade.createdAt)
  const date = Number.isNaN(when.getTime())
    ? ''
    : when.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
  const who = trade.counterpartyName?.trim() || 'sin nombre'
  const gave = trade.items.filter((item) => item.side === 'give')
  const got = trade.items.filter((item) => item.side === 'receive')
  const lines = [
    `Intercambio con ${who}${date ? ` · ${date}` : ''}`,
    '',
    `Yo di (${trade.givePercent}%):`,
    ...(gave.length > 0 ? gave.map((item) => itemLine(item, currency, fx)) : ['• Nada']),
    '',
    `Yo recibí (${trade.receivePercent}%):`,
    ...(got.length > 0 ? got.map((item) => itemLine(item, currency, fx)) : ['• Nada']),
    '',
    cashLine(trade.cashDiffMxn, currency, fx),
    `Total que di: ${bothCurrencies(trade.giveTotalMxn, currency, fx)}`,
    `Total que recibí: ${bothCurrencies(trade.receiveTotalMxn, currency, fx)}`,
  ]
  if (trade.notes?.trim()) lines.push('', `Nota: ${trade.notes.trim()}`)
  return lines
}

export function tradeShareText(trade: ClosedTrade, usdToMxn: number): string {
  return tradeShareLines(trade, usdToMxn).join('\n')
}

export function downloadTradePng(trade: ClosedTrade, usdToMxn: number): void {
  const width = 920
  const padding = 36
  const lineHeight = 28
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No pude armar la imagen del resumen.')
  context.font = '16px sans-serif'
  const lines = tradeShareLines(trade, usdToMxn).flatMap((line) =>
    wrapLine(line, width - padding * 2, (text) => context.measureText(text).width),
  )
  const height = padding * 2 + 18 + lines.length * lineHeight
  canvas.width = width
  canvas.height = height

  context.fillStyle = '#101410'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#dff25a'
  context.fillRect(0, 0, width, 8)
  context.font = '600 22px sans-serif'
  context.fillStyle = '#f4f7f2'
  context.fillText('Kardexia · Intercambio', padding, padding + 8)
  context.font = '16px sans-serif'
  lines.forEach((line, index) => {
    const y = padding + 48 + index * lineHeight
    context.fillStyle = line.startsWith('Yo ') || line.startsWith('Total') || line.startsWith('Efectivo') ? '#dff25a' : '#f4f7f2'
    context.fillText(line, padding, y)
  })

  canvas.toBlob((blob) => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'intercambio.png'
    link.click()
    URL.revokeObjectURL(url)
  }, 'image/png')
}
