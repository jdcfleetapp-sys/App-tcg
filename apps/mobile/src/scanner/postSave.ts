import { plural } from '../../../../packages/shared/src/text/plural.ts'

/** Lo último que se guardó desde `REVISAR LOTE`, para confirmarlo y abrir la carpeta. */
export type SavedBatch = { copies: number; binderId: string; binderName: string }

/** «3 cartas guardadas en Pokémon 151». */
export function savedMessage(saved: SavedBatch): string {
  return `${plural(saved.copies, 'carta guardada', 'cartas guardadas')} en ${saved.binderName}`
}

/** Qué se ve en el lote: la lista, la confirmación de lo guardado o el lote vacío. */
export function reviewView(state: { items: unknown[]; pending: number; lastSaved: SavedBatch | null }): 'list' | 'saved' | 'empty' {
  if (state.items.length > 0 || state.pending > 0) return 'list'
  return state.lastSaved ? 'saved' : 'empty'
}

/**
 * Una foto que ya entró al lote empieza otra ronda: se borra el aviso anterior (p. ej. «Se ven varias cartas»)
 * y la confirmación de lo guardado.
 */
export const SHOT_TAKEN = { notice: '', lastSaved: null } as const

/** Nota de `TU FOTO` cuando no llegó el recuadro de la carta. */
export function photoNote(item: { photoCropped?: boolean; fromPage?: boolean }): string | null {
  if (item.photoCropped !== false) return null
  return item.fromPage ? 'Foto de la página completa: no llegó el recuadro de esta carta.' : 'Foto completa: no llegó el recuadro de la carta.'
}
