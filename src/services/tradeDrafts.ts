import { parseStoredTrade, type StoredTrade } from '../context/TradeContext'
import { safeGetItem, safeSetItem } from '../lib/storage'
import { supabase } from '../lib/supabase'

const LOCAL_KEY = 'app-tcg.trade-drafts.v1'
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

function readLocal(): NamedTradeDraft[] {
  try {
    const raw = safeGetItem(LOCAL_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => {
        if (!item || typeof item !== 'object') return null
        const row = item as Partial<NamedTradeDraft>
        if (typeof row.id !== 'string' || typeof row.name !== 'string') return null
        return {
          id: row.id,
          name: cleanName(row.name),
          payload: parseStoredTrade(row.payload),
          updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : new Date().toISOString(),
        }
      })
      .filter((item): item is NamedTradeDraft => item != null)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
  } catch {
    return []
  }
}

function writeLocal(drafts: NamedTradeDraft[]) {
  if (!safeSetItem(LOCAL_KEY, JSON.stringify(drafts))) {
    throw new Error('No pude guardar el borrador en este navegador.')
  }
}

function fromRow(row: DraftRow): NamedTradeDraft {
  return {
    id: row.id,
    name: cleanName(row.name),
    payload: parseStoredTrade(row.payload),
    updatedAt: row.updated_at,
  }
}

export async function listTradeDrafts(userId: string | null): Promise<NamedTradeDraft[]> {
  if (!userId) return readLocal()
  const { data, error } = await supabase
    .from('trade_drafts')
    .select('id, name, payload, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
  if (error) throw new Error(error.message)
  return ((data ?? []) as DraftRow[]).map(fromRow)
}

export async function saveTradeDraft(userId: string | null, name: string, payload: StoredTrade): Promise<NamedTradeDraft> {
  const nextName = cleanName(name)
  const snapshot = parseStoredTrade(payload)
  if (!userId) {
    const draft: NamedTradeDraft = {
      id: crypto.randomUUID(),
      name: nextName,
      payload: snapshot,
      updatedAt: new Date().toISOString(),
    }
    writeLocal([draft, ...readLocal()])
    return draft
  }
  const { data, error } = await supabase
    .from('trade_drafts')
    .insert({ user_id: userId, name: nextName, payload: snapshot })
    .select('id, name, payload, updated_at')
    .single()
  if (error || !data) throw new Error(error?.message || 'No pude guardar el borrador.')
  return fromRow(data as DraftRow)
}

export async function renameTradeDraft(userId: string | null, id: string, name: string): Promise<void> {
  const nextName = cleanName(name)
  if (!userId) {
    writeLocal(readLocal().map((draft) => (draft.id === id ? { ...draft, name: nextName, updatedAt: new Date().toISOString() } : draft)))
    return
  }
  const { error } = await supabase
    .from('trade_drafts')
    .update({ name: nextName, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function deleteTradeDraft(userId: string | null, id: string): Promise<void> {
  if (!userId) {
    writeLocal(readLocal().filter((draft) => draft.id !== id))
    return
  }
  const { error } = await supabase.from('trade_drafts').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}
