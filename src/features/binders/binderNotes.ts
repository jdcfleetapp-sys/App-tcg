import { safeGetItem, safeSetItem } from '../../lib/storage'

const KEY = 'app-tcg.binderCardNotes.v1'

function readAll(): Record<string, string> {
  try {
    const raw = safeGetItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    )
  } catch {
    return {}
  }
}

export function readBinderCardNote(cardRowId: string): string {
  return readAll()[cardRowId] ?? ''
}

export function writeBinderCardNote(cardRowId: string, note: string) {
  const next = readAll()
  const trimmed = note.trim().slice(0, 500)
  if (trimmed) next[cardRowId] = trimmed
  else delete next[cardRowId]
  safeSetItem(KEY, JSON.stringify(next))
}
