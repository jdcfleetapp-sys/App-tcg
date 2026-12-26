import { safeGetItem, safeRemoveItem, safeSetItem } from '../lib/storage.ts'

/** Las notas viven en `binder_cards.notes`. Esta clave solo guarda las que se escribieron antes de eso. */
const KEY = 'app-tcg.binderCardNotes.v1'

export const NOTE_MAX = 2000

export function readLocalNotes(): Record<string, string> {
  try {
    const parsed = JSON.parse(safeGetItem(KEY) ?? 'null') as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '',
      ),
    )
  } catch {
    return {}
  }
}

export function forgetLocalNote(cardRowId: string) {
  const next = readLocalNotes()
  if (!(cardRowId in next)) return
  delete next[cardRowId]
  if (Object.keys(next).length > 0) safeSetItem(KEY, JSON.stringify(next))
  else safeRemoveItem(KEY)
}

export function cleanNote(note: string): string | null {
  return note.trim().slice(0, NOTE_MAX) || null
}

/** Une la nota de la cuenta con la de este navegador. Null si no caben juntas: no se recorta ninguna. */
export function joinNotes(saved: string | null | undefined, local: string): string | null {
  const own = local.trim()
  if (!saved) return own.slice(0, NOTE_MAX)
  if (saved.includes(own)) return saved
  const joined = `${saved}\n${own}`
  return joined.length <= NOTE_MAX ? joined : null
}
