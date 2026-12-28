import { roundCents } from '../../lib/currency'
import { listBinderCardsForBinders, listMyBinders } from '../../services/binders'
import { toCsv } from '../../lib/csv'
import { variantLabel } from '../../services/cardVariants'
import {
  loadBinderQuoteState,
  priceBinderCards,
  refreshMissingBinderPrices,
  type PricedBinderLine,
} from '../binders/binderPricing'

const HEADER = [
  'Carpeta', 'Carta', 'Expansión', 'Número', 'Idioma', 'Condición', 'Variante', 'Cantidad', 'Certificadora', 'Grado',
  'Certificado', 'Pagado c/u (MXN)', 'Mercado c/u (MXN)', 'Trato / Efectivo c/u (MXN)',
]

const cents = (value: number | null) => (value == null ? null : roundCents(value))

export function inventoryCsv(rows: { folder: string; line: PricedBinderLine }[]): string {
  const lines = rows.map(({ folder, line }) => [
    folder, line.name, line.setName, line.numberLabel, line.language, line.condition, variantLabel(line.variant), line.quantity,
    line.gradingCompany, line.grade, line.certNumber, line.pricePaid, cents(line.intercambio), cents(line.efectivo),
  ])
  return toCsv([HEADER, ...lines])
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
