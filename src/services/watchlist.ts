import { readAllRows } from '../lib/readAllRows'
import { supabase } from '../lib/supabase'

const listeners = new Set<() => void>()

/** Avisa cuando se sigue o se deja de seguir una carta desde cualquier pantalla. */
export function onWatchlistChange(run: () => void): () => void {
  listeners.add(run)
  return () => {
    listeners.delete(run)
  }
}

function changed(): void {
  for (const listener of listeners) listener()
}

/** Ids de las cartas seguidas, de la más reciente a la más antigua. */
export async function listWatchedCardIds(): Promise<string[]> {
  const rows = await readAllRows((from, to) =>
    supabase
      .from('user_watchlist')
      .select('card_id')
      .order('created_at', { ascending: false })
      .order('card_id', { ascending: true })
      .range(from, to),
  ).catch(() => {
    throw new Error('No pude cargar tu Watchlist. Revisa tu conexión e intenta otra vez.')
  })
  return rows.map((row) => String(row.card_id))
}

export async function isCardWatched(cardId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('user_watchlist')
    .select('card_id')
    .eq('card_id', cardId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean(data)
}

export async function addCardWatch(userId: string, cardId: string): Promise<void> {
  const { error } = await supabase.from('user_watchlist').insert({ user_id: userId, card_id: cardId })
  if (error && error.code !== '23505') throw new Error(error.message)
  changed()
}

export async function removeCardWatch(cardId: string): Promise<void> {
  const { error } = await supabase.from('user_watchlist').delete().eq('card_id', cardId)
  if (error) throw new Error(error.message)
  changed()
}
