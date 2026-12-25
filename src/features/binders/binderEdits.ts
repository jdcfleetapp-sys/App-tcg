import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import type { GradingCompany } from '../../lib/grading'
import { supabase } from '../../lib/supabase'

export type BinderCardPatch = {
  language?: CardLanguage
  condition?: CardCondition
  variant?: string
  quantity?: number
  price_paid_mxn?: number | null
  grading_company?: GradingCompany | null
  grade?: string | null
  cert_number?: string | null
  graded_value_mxn?: number | null
  notes?: string | null
  /** Otra carpeta de la misma persona. */
  binder_id?: string
}

function failure(error: { message: string; code?: string }): Error {
  if (error.code === '42501') return new Error('No tienes permiso para hacer eso.')
  return new Error(error.message)
}

export async function patchBinderCard(id: string, patch: BinderCardPatch): Promise<void> {
  const { error } = await supabase.from('binder_cards').update(patch).eq('id', id)
  if (error) throw failure(error)
}
