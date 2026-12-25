import type { GradingCompany } from '../catalog/grading.ts'
import type { CardCondition, CardLanguage } from '../pricing/priceEngine.ts'

export type BinderRow = {
  id: string
  name: string
  share_slug: string
  is_public: boolean
  created_at: string
}

export type BinderCardRow = {
  id: string
  binder_id: string
  card_id: string
  language: CardLanguage | null
  condition: CardCondition | null
  variant: string
  quantity: number
  price_paid_mxn: number | null
  grading_company: GradingCompany | null
  grade: string | null
  cert_number: string | null
  graded_value_mxn: number | null
  /** Privadas: nunca salen en una carpeta compartida. */
  notes?: string | null
}

export type NewBinderCard = {
  /** Id elegido por el navegador, para poder reintentar sin duplicar. */
  id?: string
  binderId: string
  cardId: string
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  pricePaidMxn: number | null
  gradingCompany?: GradingCompany | null
  grade?: string | null
  certNumber?: string | null
  gradedValueMxn?: number | null
}
