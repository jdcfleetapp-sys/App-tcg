import { supabase } from '../lib/supabase'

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
}

export async function removeCardWatch(cardId: string): Promise<void> {
  const { error } = await supabase.from('user_watchlist').delete().eq('card_id', cardId)
  if (error) throw new Error(error.message)
}
