import type { BinderCardRow } from '../../services/binders'
import { loadBinderQuoteState, refreshMissingBinderPrices } from '../binders/binderPricing'
import type { CardFacts } from './importState'

/** Variantes y precios de hoy de estas cartas, con las mismas fuentes que usa la carpeta. */
export async function loadCardFacts(cards: { cardId: string; variant: string | null }[]): Promise<Map<string, CardFacts>> {
  const rows = cards.map(({ cardId, variant }): BinderCardRow => ({
    id: cardId,
    binder_id: '',
    card_id: cardId,
    language: null,
    condition: null,
    variant: variant ?? 'normal',
    quantity: 1,
    price_paid_mxn: null,
    grading_company: null,
    grade: null,
    cert_number: null,
    graded_value_mxn: null,
  }))
  const ids = [...new Set(cards.map((card) => card.cardId))]
  const state = await refreshMissingBinderPrices(rows, await loadBinderQuoteState(ids))
  return new Map(ids.map((id) => [id, { variants: state.variants.get(id) ?? [], rarity: state.cache.get(id)?.rarity ?? '' }]))
}
