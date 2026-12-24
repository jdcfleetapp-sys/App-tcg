import { supabase } from '../lib/supabase'

export const COMMENT_MAX = 240

export type SellerReview = {
  id: string
  reviewerId: string
  displayName: string | null
  rating: number
  comment: string | null
  createdAt: string
}

export type SellerReputation = {
  /** null si todavía no tiene reseñas. */
  average: number | null
  total: number
  trades: number
}

const REVIEW_COLUMNS = 'id,reviewer_id,rating,comment,created_at,reviewer:profiles!seller_reviews_reviewer_id_fkey(display_name)'

function mapReview(row: Record<string, unknown>): SellerReview {
  const reviewer = (Array.isArray(row.reviewer) ? row.reviewer[0] : row.reviewer) as { display_name?: string | null } | null | undefined
  return {
    id: String(row.id),
    reviewerId: String(row.reviewer_id),
    displayName: reviewer?.display_name?.trim() || null,
    rating: Math.min(5, Math.max(1, Number(row.rating) || 1)),
    comment: typeof row.comment === 'string' && row.comment.trim() ? row.comment : null,
    createdAt: String(row.created_at),
  }
}

function failure(error: { message: string; code?: string }): Error {
  if (error.code === '42501') return new Error('No puedes calificar esta tienda con tu cuenta.')
  if (error.code === '23514') return new Error('Elige de 1 a 5 estrellas y un comentario de máximo 240 caracteres.')
  return new Error(error.message)
}

export async function getSellerReputation(sellerId: string): Promise<SellerReputation> {
  const [rating, trades] = await Promise.all([
    supabase.rpc('get_seller_rating', { p_seller_id: sellerId }),
    supabase.rpc('get_seller_trade_count', { p_user_id: sellerId }),
  ])
  if (rating.error) throw failure(rating.error)
  const row = (Array.isArray(rating.data) ? rating.data[0] : rating.data) as { average?: unknown; total?: unknown } | null
  const total = Number(row?.total) || 0
  return { average: total > 0 ? Number(row?.average) : null, total, trades: Number(trades.data) || 0 }
}

/** Las más recientes primero. */
export async function listSellerReviews(sellerId: string, limit: number): Promise<SellerReview[]> {
  const { data, error } = await supabase
    .from('seller_reviews')
    .select(REVIEW_COLUMNS)
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapReview(row as Record<string, unknown>))
}

export async function getMyReview(sellerId: string, userId: string): Promise<SellerReview | null> {
  const { data, error } = await supabase
    .from('seller_reviews')
    .select(REVIEW_COLUMNS)
    .eq('seller_id', sellerId)
    .eq('reviewer_id', userId)
    .maybeSingle()
  if (error) throw failure(error)
  return data ? mapReview(data as Record<string, unknown>) : null
}

/** Crea la reseña o cambia la que ya existe: la base admite una por persona y tienda. */
export async function saveReview(
  sellerId: string,
  userId: string,
  mine: SellerReview | null,
  input: { rating: number; comment: string },
): Promise<void> {
  const values = { rating: input.rating, comment: input.comment.trim() || null }
  const { error } = mine
    ? await supabase.from('seller_reviews').update(values).eq('id', mine.id)
    : await supabase.from('seller_reviews').insert({ seller_id: sellerId, reviewer_id: userId, ...values })
  if (error) throw failure(error)
}

export async function deleteReview(id: string): Promise<void> {
  const { error } = await supabase.from('seller_reviews').delete().eq('id', id)
  if (error) throw failure(error)
}
