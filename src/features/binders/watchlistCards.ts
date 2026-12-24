import type { CardLanguage } from '../../engine/priceEngine'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import type { BinderCardRow } from '../../services/binders'

/**
 * La Watchlist guarda solo el id. Con esta forma se cotiza igual que una copia NM de una carpeta:
 * mismo caché, misma variante base (`normal`) y mismo pedido de actualización al servidor.
 */
export function watchedCardRow(cardId: string, language: CardLanguage): BinderCardRow {
  return {
    id: cardId,
    binder_id: '',
    card_id: cardId,
    language: isJapaneseCardId(cardId) ? 'JP' : language,
    condition: 'NM',
    variant: 'normal',
    quantity: 1,
    price_paid_mxn: null,
    grading_company: null,
    grade: null,
    cert_number: null,
    graded_value_mxn: null,
  }
}
