import { parseStoredTrade, type StoredTrade } from '../context/TradeContext'
import { supabase } from '../lib/supabase'

const NAME_LIMIT = 80

export type NamedTradeDraft = {
  id: string
  name: string
  payload: StoredTrade
  updatedAt: string
}

type DraftRow = {
  id: string
  name: string
  payload: unknown
  updated_at: string
}

function cleanName(name: string): string {
  const next = name.trim().replace(/\s+/g, ' ').slice(0, NAME_LIMIT)
  return next || 'Borrador'
}

function fromRow(row: DraftRow): NamedTradeDraft {
  return {
    id: row.id,
    name: cleanName(row.name),
    payload: parseStoredTrade(row.payload),
    updatedAt: row.updated_at,
  }
}

export async function listTradeDrafts(userId: string): Promise<NamedTradeDraft[]> {
  const { data, error } = await supabase
    .from('trade_drafts')
    .select('id, name, payload, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
  if (error) throw new Error(error.message)
  return ((data ?? []) as DraftRow[]).map(fromRow)
}

export async function saveTradeDraft(userId: string, name: string, payload: StoredTrade): Promise<NamedTradeDraft> {
  const nextName = cleanName(name)
  const snapshot = parseStoredTrade(payload)
  const { data, error } = await supabase
    .from('trade_drafts')
    .insert({ user_id: userId, name: nextName, payload: snapshot })
    .select('id, name, payload, updated_at')
    .single()
  if (error || !data) throw new Error(error?.message || 'No pude guardar el borrador.')
  return fromRow(data as DraftRow)
}

export async function renameTradeDraft(userId: string, id: string, name: string): Promise<void> {
  const nextName = cleanName(name)
  const { error } = await supabase
    .from('trade_drafts')
    .update({ name: nextName, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function deleteTradeDraft(userId: string, id: string): Promise<void> {
  const { error } = await supabase.from('trade_drafts').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}
