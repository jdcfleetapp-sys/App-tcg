import { listBinderCardsForBinders, listMyBinders, type BinderCardRow, type BinderRow } from '../../services/binders'
import { supabase } from '../../lib/supabase'
import {
  loadBinderQuoteState,
  paidPerformance,
  priceBinderCards,
  refreshMissingBinderPrices,
  sumBinderLines,
  topBinderLines,
  type BinderQuoteState,
  type PaidPerformance,
  type PricedBinderLine,
} from '../binders/binderPricing'

export type FolderStat = { id: string; name: string; cards: number; valueMxn: number }

export type ProfileStats = {
  cards: number
  graded: number
  trades: number
  valueMxn: number
  performance: PaidPerformance
  top: PricedBinderLine[]
  folders: FolderStat[]
}

/** Lo leído de la cuenta. El resumen se calcula de aquí, así un cambio en una carpeta se ve sin volver a leer. */
export type ProfileData = {
  binders: BinderRow[]
  cards: BinderCardRow[]
  trades: number
  quotes: BinderQuoteState
  /** Cartas cuyo precio ya se consultó, lo tengan o no. */
  quoted: ReadonlySet<string>
}

export type OpenBinder = {
  binders: BinderRow[]
  activeId: string | null
  cards: BinderCardRow[]
  cardsReady: boolean
  cardsFailed: boolean
}

async function countTrades(): Promise<number> {
  const { count, error } = await supabase.from('trades').select('id', { count: 'exact', head: true })
  if (error) throw new Error(error.message)
  return count ?? 0
}

/** Avisa dos veces: con los precios guardados y, si faltaba alguno, con los completos. */
export async function loadProfileData(onData: (data: ProfileData) => void): Promise<void> {
  const [binders, trades] = await Promise.all([listMyBinders(), countTrades()])
  const cards = await listBinderCardsForBinders(binders.map((binder) => binder.id))
  const ids = cards.map((card) => card.card_id)
  const quotes = await loadBinderQuoteState(ids)
  const data: ProfileData = { binders, cards, trades, quotes, quoted: new Set(ids) }
  onData(data)
  const refreshed = await refreshMissingBinderPrices(cards, quotes)
  if (refreshed !== quotes) onData({ ...data, quotes: refreshed })
}

/** Pone en el resumen las carpetas y las cartas de la carpeta activa tal como están en pantalla. */
export function withOpenBinder(data: ProfileData, open: OpenBinder): ProfileData {
  const binderIds = new Set(open.binders.map((binder) => binder.id))
  const { activeId } = open
  const usable =
    activeId != null && open.cardsReady && !open.cardsFailed && open.cards.every((card) => card.binder_id === activeId)
  const others = data.cards.filter((card) => binderIds.has(card.binder_id) && !(usable && card.binder_id === activeId))
  return { ...data, binders: open.binders, cards: usable ? [...others, ...open.cards] : others }
}

export function unquotedCards(data: ProfileData): BinderCardRow[] {
  return data.cards.filter((card) => !data.quoted.has(card.card_id))
}

export function withQuotes(data: ProfileData, quotes: BinderQuoteState, quoted: string[] = []): ProfileData {
  return {
    ...data,
    quotes: {
      cache: new Map([...data.quotes.cache, ...quotes.cache]),
      identities: new Map([...data.quotes.identities, ...quotes.identities]),
      variants: new Map([...data.quotes.variants, ...quotes.variants]),
      fx: quotes.fx,
    },
    quoted: new Set([...data.quoted, ...quoted]),
  }
}

export function summarizeProfile({ binders, cards, trades, quotes, quoted }: ProfileData): ProfileStats {
  const lines = priceBinderCards(cards, quotes)
  const totals = sumBinderLines(lines)
  const owner = new Map(cards.map((card) => [card.id, card.binder_id]))
  return {
    cards: totals.quantity,
    graded: lines.reduce((sum, line) => sum + (line.gradingCompany ? line.quantity : 0), 0),
    trades,
    valueMxn: totals.intercambio,
    // Mientras se consulta el precio de una carta recién agregada, todavía no se dice que no tiene.
    performance: paidPerformance(lines.filter((line) => quoted.has(line.cardId))),
    top: topBinderLines(lines),
    folders: binders.map((binder) => {
      const own = sumBinderLines(lines.filter((line) => owner.get(line.id) === binder.id))
      return { id: binder.id, name: binder.name, cards: own.quantity, valueMxn: own.intercambio }
    }),
  }
}
