import { listBinderCardsForBinders, listMyBinders } from '../../services/binders'
import { variantLabel } from '../../services/cardVariants'
import {
  loadBinderQuoteState,
  priceBinderCards,
  refreshMissingBinderPrices,
  type PricedBinderLine,
} from '../binders/binderPricing'

const HEADER = [
  'Carpeta', 'Carta', 'Expansión', 'Número', 'Idioma', 'Condición', 'Variante', 'Cantidad', 'Certificadora', 'Grado',
  'Certificado', 'Pagado c/u (MXN)', 'Intercambio c/u (MXN)', 'Efectivo c/u (MXN)',
]

function cell(value: string | number | null): string {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  // Excel ejecuta como fórmula un texto que empieza así, y el nombre de una carpeta es libre.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function inventoryCsv(rows: { folder: string; line: PricedBinderLine }[]): string {
  const lines = rows.map(({ folder, line }) => [
    folder, line.name, line.setName, line.numberLabel, line.language, line.condition, variantLabel(line.variant), line.quantity,
    line.gradingCompany, line.grade, line.certNumber, line.pricePaid, line.intercambio, line.efectivo,
  ])
  // La marca inicial hace que Excel lea bien los acentos.
  return `\uFEFF${[HEADER, ...lines].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
}

export async function buildInventoryCsv(): Promise<string> {
  const binders = await listMyBinders()
  const cards = await listBinderCardsForBinders(binders.map((binder) => binder.id))
  if (cards.length === 0) throw new Error('Todavía no tienes cartas para exportar.')
  const saved = await loadBinderQuoteState(cards.map((card) => card.card_id))
  const lines = priceBinderCards(cards, await refreshMissingBinderPrices(cards, saved))
  const names = new Map(binders.map((binder) => [binder.id, binder.name]))
  return inventoryCsv(lines.map((line, index) => ({ folder: names.get(cards[index]!.binder_id) ?? '', line })))
}

export function downloadCsv(csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `kardexia-inventario-${new Date().toLocaleDateString('sv-SE')}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
