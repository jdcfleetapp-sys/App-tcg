import { requestPriceRefresh } from '../pricing/refreshPrices.ts'
import type { BinderCardRow } from '../types/binders.ts'
import { isStalePrice, loadBinderQuoteState, needsPrice, refreshMissingBinderPrices, type BinderQuoteState } from './binderPricing.ts'

/**
 * Precios de las cartas de una carpeta: primero lo guardado (`onState`), luego pide en segundo plano lo viejo
 * y completa lo que falta (`onRefreshing` mientras tanto). `cards()` da las filas de ese momento.
 */
export async function loadBinderQuotes(
  cardIds: string[],
  cards: () => BinderCardRow[],
  handlers: { onState: (state: BinderQuoteState) => void; onRefreshing: (refreshing: boolean) => void },
  isActive: () => boolean,
): Promise<void> {
  const state = await loadBinderQuoteState(cardIds)
  if (!isActive()) return
  handlers.onState(state)
  requestPriceRefresh(cardIds.filter((id) => isStalePrice(state.cache.get(id))))

  const missing = cards().some((card) => needsPrice(card, state.cache.get(card.card_id), state.variants.get(card.card_id) ?? []))
  if (!missing) return
  handlers.onRefreshing(true)
  try {
    await refreshMissingBinderPrices(cards(), state, (next: BinderQuoteState) => {
      if (isActive()) handlers.onState(next)
    })
  } finally {
    if (isActive()) handlers.onRefreshing(false)
  }
}

/** Lo que identifica la cartera para su historial: cambia si cambia una carta, su variante, idioma o cantidad. */
export function portfolioKey(lines: { cardId: string; variant: string; language: string; quantity: number }[]): string {
  return lines.map((line) => `${line.cardId}:${line.variant}:${line.language}:${line.quantity}`).join('|')
}
