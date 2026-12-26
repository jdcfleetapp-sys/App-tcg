import type { CardCondition, CardLanguage } from '../pricing/priceEngine.ts'
import type { BinderCardRow } from '../types/binders.ts'
import { addBinderCard } from './binders.ts'
import { patchBinderCard } from './binderEdits.ts'
import { mergePaid } from './paidPrice.ts'
import { findSameCopy } from './sameCopy.ts'

export type NewCopy = {
  /** Id para la fila nueva: reintentar con el mismo no crea otra. */
  rowId?: string
  cardId: string
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  pricePaidMxn: number | null
}

/**
 * Guarda una copia sin gradear como la carpeta activa de la web: si ya hay una fila igual le suma la cantidad
 * (y promedia lo pagado); si no, crea la fila. Devuelve las filas de la carpeta ya actualizadas.
 */
export async function saveCopy(cards: BinderCardRow[], binderId: string, copy: NewCopy): Promise<BinderCardRow[]> {
  const variant = copy.variant.trim() || 'normal'
  if (copy.rowId && cards.some((card) => card.id === copy.rowId)) return cards
  const existing = findSameCopy(cards, binderId, { ...copy, variant, gradingCompany: null, grade: null })
  if (existing) {
    const quantity = existing.quantity + copy.quantity
    const price_paid_mxn =
      copy.pricePaidMxn == null
        ? existing.price_paid_mxn
        : mergePaid({ quantity: existing.quantity, paid: existing.price_paid_mxn }, { quantity: copy.quantity, paid: copy.pricePaidMxn })
    await patchBinderCard(existing.id, copy.pricePaidMxn == null ? { quantity } : { quantity, price_paid_mxn })
    return cards.map((card) => (card.id === existing.id ? { ...card, quantity, price_paid_mxn } : card))
  }
  const saved = await addBinderCard({
    id: copy.rowId,
    binderId,
    cardId: copy.cardId,
    language: copy.language,
    condition: copy.condition,
    variant,
    quantity: copy.quantity,
    pricePaidMxn: copy.pricePaidMxn,
    gradingCompany: null,
    grade: null,
    certNumber: null,
    gradedValueMxn: null,
  })
  return cards.some((card) => card.id === saved.id) ? cards : [...cards, saved]
}
