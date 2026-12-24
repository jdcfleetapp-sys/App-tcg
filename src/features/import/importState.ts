import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { toCsv } from '../../lib/csv'
import { preferredVariant, resolveVariant, variantLabel, type CardVariantPrice } from '../../services/cardVariants'
import type { FxRates } from '../../services/fx'
import type { CardHit } from '../../services/tcgdex'
import { quoteVariant } from '../../services/variantPrices'
import { paidInMxn, type ImportCopy } from './importPlan'
import type { PaidCurrency } from './importRows'
import type { ImportMatch } from './matchImport'

export type ImportItem = ImportMatch & {
  choiceId: string | null
  /** Lo que la persona eligió a mano; null deja lo que dice el archivo. */
  variant: string | null
  confirmed: boolean
  discarded: boolean
}

export type ImportGroup = 'ready' | 'confirm' | 'missing'

export type CardFacts = { variants: CardVariantPrice[]; rarity: string }

export function itemFromMatch(match: ImportMatch): ImportItem {
  return { ...match, choiceId: match.suggestedId, variant: null, confirmed: false, discarded: false }
}

export function chosenHit(item: ImportItem): CardHit | null {
  return item.candidates.find((hit) => hit.id === item.choiceId) ?? null
}

/** La variante que se guardaría y, si no es segura, por qué. */
export function variantOf(item: ImportItem, variants: CardVariantPrice[]): { id: string; doubt: string | null } {
  if (item.variant) return { id: item.variant, doubt: null }
  const written = item.row.variant
  if (variants.length === 0) return { id: written ?? 'normal', doubt: null }
  const base = preferredVariant(variants)!.id
  if (written && written !== 'normal') {
    const match = resolveVariant(written, variants)
    return match
      ? { id: match.id, doubt: null }
      : { id: base, doubt: `El catálogo no tiene esta carta en ${variantLabel(written)}` }
  }
  if (variants.length === 1) return { id: base, doubt: null }
  const exact = written ? variants.find((variant) => variant.id === 'normal' || variant.id === 'unlimited') : null
  return exact ? { id: exact.id, doubt: null } : { id: base, doubt: 'Existe en varias variantes' }
}

/** Lo que falta confirmar de una fila con carta elegida. */
export function doubtsOf(item: ImportItem, variants: CardVariantPrice[]): string[] {
  const doubts = [...item.row.notes]
  if (!item.certain) doubts.unshift(item.choiceId ? 'Puede ser otra carta con ese nombre o número' : 'Ninguna coincide en todo: elige la correcta')
  const { doubt } = variantOf(item, variants)
  if (doubt && item.choiceId) doubts.push(doubt)
  return doubts
}

export function groupOf(item: ImportItem, variants: CardVariantPrice[]): ImportGroup {
  if (item.discarded || item.row.problem || item.candidates.length === 0) return 'missing'
  if (item.choiceId && (item.confirmed || doubtsOf(item, variants).length === 0)) return 'ready'
  return 'confirm'
}

export function missingReason(item: ImportItem): string {
  return item.row.problem ?? (item.discarded ? 'La descartaste' : 'No está en el catálogo')
}

export type ImportOptions = {
  language: CardLanguage
  currency: PaidCurrency
  marketForUnpaid: boolean
  fx: FxRates
}

export function copyOf(item: ImportItem, facts: CardFacts | undefined, options: ImportOptions): ImportCopy & { todayMxn: number | null } {
  const { row } = item
  const cardId = item.choiceId!
  const variants = facts?.variants ?? []
  const variant = variantOf(item, variants).id
  const spoken = row.language && row.language !== 'JP' ? row.language : options.language
  const language: CardLanguage = isJapaneseCardId(cardId) ? 'JP' : spoken
  const condition: CardCondition = row.condition ?? 'NM'
  // El precio de una carta suelta no es referencia de una graduada.
  const todayMxn = row.gradingCompany
    ? null
    : quoteVariant(resolveVariant(variant, variants), { rarity: facts?.rarity ?? '', condition, language, fx: options.fx }).intercambio
  const paid = paidInMxn(row.paid, options.currency, options.fx)
  return {
    cardId,
    language,
    condition,
    variant,
    quantity: row.quantity,
    gradingCompany: row.gradingCompany,
    grade: row.grade,
    certNumber: row.certNumber,
    pricePaidMxn: paid ?? (options.marketForUnpaid ? todayMxn : null),
    todayMxn,
  }
}

/** Las filas sin resolver, con sus columnas originales si vinieron de un archivo. */
export function pendingCsv(items: ImportItem[], headers: string[] | null): string {
  if (headers) return toCsv([[...headers, 'Motivo'], ...items.map((item) => [...headers.map((_, index) => item.row.cells?.[index] ?? ''), reason(item)])])
  return toCsv([
    ['Nombre', 'Set', 'Número', 'Cantidad', 'Texto original', 'Motivo'],
    ...items.map(({ row, ...rest }) => [
      row.name,
      row.setName ?? row.setCode ?? '',
      row.number ? `${row.number}${row.total ? `/${row.total}` : ''}` : '',
      row.quantity,
      row.source,
      reason({ row, ...rest }),
    ]),
  ])
}

function reason(item: ImportItem): string {
  return item.discarded || item.row.problem || item.candidates.length === 0 ? missingReason(item) : 'Por confirmar'
}
