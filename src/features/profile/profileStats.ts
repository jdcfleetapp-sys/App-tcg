import { listBinderCardsForBinders, listMyBinders } from '../../services/binders'
import { supabase } from '../../lib/supabase'
import {
  loadBinderQuoteState,
  priceBinderCards,
  refreshMissingBinderPrices,
  sumBinderLines,
  type PricedBinderLine,
} from '../binders/binderPricing'

export type FolderStat = { id: string; name: string; cards: number; valueMxn: number }

export type ProfileStats = {
  cards: number
  graded: number
  trades: number
  valueMxn: number
  /** Suma de lo pagado y del valor actual, solo de cartas con precio de compra. */
  paidMxn: number | null
  paidValueMxn: number
  folders: FolderStat[]
}

/** Una carta sin precio de referencia no cuenta: valdría cero y parecería una pérdida total. */
export function paidTotals(lines: PricedBinderLine[]): { paidMxn: number | null; paidValueMxn: number } {
  const paid = lines.filter((line) => line.pricePaid != null && line.intercambio != null)
  if (paid.length === 0) return { paidMxn: null, paidValueMxn: 0 }
  return {
    paidMxn: paid.reduce((sum, line) => sum + (line.pricePaid ?? 0) * line.quantity, 0),
    paidValueMxn: paid.reduce((sum, line) => sum + (line.intercambio ?? 0) * line.quantity, 0),
  }
}

async function countTrades(): Promise<number> {
  const { count, error } = await supabase.from('trades').select('id', { count: 'exact', head: true })
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** Avisa dos veces: con los precios guardados y, si faltaba alguno, con los completos. */
export async function loadProfileStats(onStats: (stats: ProfileStats) => void): Promise<void> {
  const [binders, trades] = await Promise.all([listMyBinders(), countTrades()])
  const cards = await listBinderCardsForBinders(binders.map((binder) => binder.id))
  const state = await loadBinderQuoteState(cards.map((card) => card.card_id))

  const summarize = (quotes: typeof state): ProfileStats => {
    const lines = priceBinderCards(cards, quotes)
    const totals = sumBinderLines(lines)
    const owner = new Map(cards.map((card) => [card.id, card.binder_id]))
    return {
      cards: totals.quantity,
      graded: lines.reduce((sum, line) => sum + (line.gradingCompany ? line.quantity : 0), 0),
      trades,
      valueMxn: totals.intercambio,
      ...paidTotals(lines),
      folders: binders.map((binder) => {
        const own = sumBinderLines(lines.filter((line) => owner.get(line.id) === binder.id))
        return { id: binder.id, name: binder.name, cards: own.quantity, valueMxn: own.intercambio }
      }),
    }
  }

  onStats(summarize(state))
  const refreshed = await refreshMissingBinderPrices(cards, state)
  if (refreshed !== state) onStats(summarize(refreshed))
}
