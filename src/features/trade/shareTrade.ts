import { formatDisplayAmount } from '../../engine/priceEngine'
import { variantLabel } from '../../services/cardVariants'
import type { ClosedTrade, ClosedTradeItem } from '../../services/trades'

function bothCurrencies(mxn: number, usdToMxn: number): string {
  return `${formatDisplayAmount(mxn, 'MXN', usdToMxn)} / ${formatDisplayAmount(mxn, 'USD', usdToMxn)}`
}

function itemLine(item: ClosedTradeItem): string {
  const setName = item.setName ? ` (${item.setName})` : ''
  return `• ${item.quantity}× ${item.cardName}${setName} · ${item.condition} · ${item.language} · ${variantLabel(item.variant)}`
}

function cashLine(mxn: number, usdToMxn: number): string {
  if (mxn === 0) return 'Efectivo: sin diferencia'
  if (mxn > 0) return `Efectivo: yo recibo ${bothCurrencies(mxn, usdToMxn)}`
  return `Efectivo: yo doy ${bothCurrencies(Math.abs(mxn), usdToMxn)}`
}

export function tradeShareLines(trade: ClosedTrade, usdToMxn: number): string[] {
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
    ...(gave.length > 0 ? gave.map(itemLine) : ['• Nada']),
    '',
    `Yo recibí (${trade.receivePercent}%):`,
    ...(got.length > 0 ? got.map(itemLine) : ['• Nada']),
    '',
    cashLine(trade.cashDiffMxn, usdToMxn),
    `Total que di: ${bothCurrencies(trade.giveTotalMxn, usdToMxn)}`,
    `Total que recibí: ${bothCurrencies(trade.receiveTotalMxn, usdToMxn)}`,
  ]
  if (trade.notes?.trim()) lines.push('', `Nota: ${trade.notes.trim()}`)
  return lines
}

export function tradeShareText(trade: ClosedTrade, usdToMxn: number): string {
  return tradeShareLines(trade, usdToMxn).join('\n')
}

export function downloadTradePng(trade: ClosedTrade, usdToMxn: number): void {
  const lines = tradeShareLines(trade, usdToMxn)
  const width = 920
  const padding = 36
  const lineHeight = 28
  const height = padding * 2 + 18 + lines.length * lineHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No pude armar la imagen del resumen.')

  context.fillStyle = '#101410'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#dff25a'
  context.fillRect(0, 0, width, 8)
  context.font = '600 22px sans-serif'
  context.fillStyle = '#f4f7f2'
  context.fillText('Tracker TCG · Intercambio', padding, padding + 8)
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
