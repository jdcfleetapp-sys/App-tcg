import type { CardCondition, CardLanguage } from '../../engine/priceEngine'

export type ListingSeed = {
  cardId: string
  cardName: string
  setName: string | null
  localId: string | null
  officialImageUrl: string | null
  language: CardLanguage
  condition: CardCondition
  variant: string
  binderCardId: string | null
  suggested: {
    intercambio: number | null
    efectivo: number | null
    tienda: number | null
  }
}

export type MarketCardFilter = {
  cardId: string
  name: string
}
