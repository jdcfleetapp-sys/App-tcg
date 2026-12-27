import type { ListingState } from '../../services/market'

export type StoreListFilter = 'all' | 'active' | 'paused'
export type BulkListingAction = 'renew' | 'pause' | 'activate' | 'delete'

export type BulkListing = {
  id: string
  title: string
  state: ListingState
}

/** Activas incluye las que están por vencer: siguen publicadas. */
export function matchesStoreFilter(state: ListingState, filter: StoreListFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'active') return state === 'active' || state === 'soon'
  return state === 'paused'
}

export function visibleListings<T extends BulkListing>(listings: T[], filter: StoreListFilter): T[] {
  return listings.filter((row) => matchesStoreFilter(row.state, filter))
}

export function storeFilterCounts(listings: BulkListing[]): Record<StoreListFilter, number> {
  return {
    all: listings.length,
    active: listings.filter((row) => matchesStoreFilter(row.state, 'active')).length,
    paused: listings.filter((row) => matchesStoreFilter(row.state, 'paused')).length,
  }
}

/** Quita ids que ya no están en la lista visible, para no operar sobre filas ocultas. */
export function pruneSelectedIds(selected: Iterable<string>, visibleIds: Iterable<string>): Set<string> {
  const visible = visibleIds instanceof Set ? visibleIds : new Set(visibleIds)
  const next = new Set<string>()
  for (const id of selected) if (visible.has(id)) next.add(id)
  return next
}

export function sameIdSet(left: Set<string>, right: Set<string>): boolean {
  if (left.size !== right.size) return false
  for (const id of left) if (!right.has(id)) return false
  return true
}

export function toggleSelectedId(selected: Set<string>, id: string): Set<string> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** Marca el tramo visible entre el ancla y el destino. Si falta alguno, solo alterna el destino. */
export function selectRangeIds(visibleIds: string[], anchorId: string | null, targetId: string, selected: Set<string>): Set<string> {
  const from = anchorId ? visibleIds.indexOf(anchorId) : -1
  const to = visibleIds.indexOf(targetId)
  if (from < 0 || to < 0) return toggleSelectedId(selected, targetId)
  const start = Math.min(from, to)
  const end = Math.max(from, to)
  const next = new Set(selected)
  for (let index = start; index <= end; index += 1) next.add(visibleIds[index])
  return next
}

export function setVisibleSelected(selected: Set<string>, visibleIds: string[], select: boolean): Set<string> {
  const next = new Set(selected)
  for (const id of visibleIds) {
    if (select) next.add(id)
    else next.delete(id)
  }
  return next
}

export function selectionState(selected: Set<string>, visibleIds: string[]): 'none' | 'some' | 'all' {
  if (visibleIds.length === 0) return 'none'
  let count = 0
  for (const id of visibleIds) if (selected.has(id)) count += 1
  if (count === 0) return 'none'
  return count === visibleIds.length ? 'all' : 'some'
}

/** Ids de la selección a los que aplica la acción. Pausar y activar ignoran el resto. */
export function getBulkTargets(action: BulkListingAction, selectedIds: Iterable<string>, listings: BulkListing[]): string[] {
  const selected = selectedIds instanceof Set ? selectedIds : new Set(selectedIds)
  const chosen = listings.filter((row) => selected.has(row.id))
  if (action === 'pause') return chosen.filter((row) => row.state === 'active' || row.state === 'soon').map((row) => row.id)
  if (action === 'activate') return chosen.filter((row) => row.state === 'paused').map((row) => row.id)
  return chosen.map((row) => row.id)
}

export function activeListingCount(listings: BulkListing[]): number {
  return listings.filter((row) => row.state === 'active' || row.state === 'soon').length
}

/** Cupo libre. `null` cuando no hay tope (administrador). */
export function remainingActiveSlots(activeCount: number, limit: number, unlimited: boolean): number | null {
  if (unlimited || !Number.isFinite(limit)) return null
  return Math.max(0, limit - activeCount)
}

/**
 * Renovar deja la publicación activa, igual que el botón individual.
 * Pausadas y vencidas ocupan un lugar nuevo; las que ya están activas no.
 */
export function idsNeedingActiveSlot(action: 'renew' | 'activate', targetIds: string[], listings: BulkListing[]): string[] {
  const byId = new Map(listings.map((row) => [row.id, row]))
  return targetIds.filter((id) => {
    const state = byId.get(id)?.state
    if (action === 'activate') return state === 'paused'
    return state === 'paused' || state === 'expired'
  })
}

/** Aviso previo si el lote pide más lugares de los que quedan. `null` si cabe. */
export function activeSlotBlockMessage(needed: number, remaining: number | null): string | null {
  if (remaining == null || needed <= remaining) return null
  if (remaining === 0) {
    return `No puedes activar más publicaciones: el cupo está lleno. Puedes activar 0 de ${needed}.`
  }
  const can = remaining === 1 ? '1 publicación' : `${remaining} publicaciones`
  return `Puedes activar ${can} de ${needed}. Pausa o elimina otras para liberar cupo.`
}
