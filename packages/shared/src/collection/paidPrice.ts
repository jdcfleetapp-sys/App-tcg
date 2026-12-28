import { roundCents } from '../pricing/currency.ts'

/** Lee un monto escrito a mano o exportado: `1,234.50`, `1.234,50`, `$250`, `MX$ 1,200`. Null si no es un monto. */
export function parseMoney(value: string): number | null {
  let text = value.replace(/[^\d.,-]/g, '')
  if (!/\d/.test(text) || /.-/.test(text)) return null
  const comma = text.lastIndexOf(',')
  const dot = text.lastIndexOf('.')
  if (comma >= 0 && dot >= 0) {
    // Con los dos signos, el último es el decimal.
    text = comma > dot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '')
  } else if (comma >= 0) {
    // En México la coma separa miles: `1,234` son mil doscientos treinta y cuatro.
    text = /^-?\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.')
  }
  const amount = Number(text)
  return Number.isFinite(amount) ? amount : null
}

/** Lo escrito en «Cuánto pagaste»: null si quedó vacío. */
export function parsePaid(value: string): number | null | 'invalid' {
  if (!value.trim()) return null
  const amount = /[a-z]/i.test(value.replace(/mxn?/gi, '')) ? null : parseMoney(value)
  return amount == null || amount < 0 ? 'invalid' : amount
}

type PaidStack = { quantity: number; paid: number | null }

/**
 * Costo por copia al juntar dos montones de la misma carta: el promedio según la cantidad. Si solo uno
 * tiene costo, ese queda para todo el montón, porque la carpeta guarda un solo costo por fila.
 */
export function mergePaid(current: PaidStack, added: PaidStack): number | null {
  if (current.paid == null) return added.paid
  if (added.paid == null) return current.paid
  const total = current.paid * current.quantity + added.paid * added.quantity
  return roundCents(total / (current.quantity + added.quantity))
}
