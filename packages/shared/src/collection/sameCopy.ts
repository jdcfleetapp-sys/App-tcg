import { sameSlab, type GradingCompany } from '../catalog/grading.ts'
import type { CardCondition, CardLanguage } from '../pricing/priceEngine.ts'
import type { BinderCardRow } from '../types/binders.ts'

/** Fila que ya guarda esta misma copia: a esa se le suma la cantidad en lugar de crear otra. */
export function findSameCopy(
  cards: BinderCardRow[],
  binderId: string,
  copy: {
    cardId: string
    language: CardLanguage
    condition: CardCondition
    variant: string
    gradingCompany: GradingCompany | null
    grade: string | null
  },
): BinderCardRow | null {
  return (
    cards.find(
      (card) =>
        card.binder_id === binderId &&
        card.card_id === copy.cardId &&
        card.language === copy.language &&
        card.condition === copy.condition &&
        card.variant === copy.variant &&
        sameSlab(card, copy),
    ) ?? null
  )
}
