import { describe, expect, it } from 'vitest'
import {
  activeSlotBlockMessage,
  getBulkTargets,
  idsNeedingActiveSlot,
  pruneSelectedIds,
  remainingActiveSlots,
  selectRangeIds,
  selectionState,
  setVisibleSelected,
  storeFilterCounts,
  visibleListings,
  type BulkListing,
} from './listingBulk'

const row = (id: string, state: BulkListing['state']): BulkListing => ({ id, title: id, state })

const listings: BulkListing[] = [
  row('a', 'active'),
  row('b', 'soon'),
  row('c', 'paused'),
  row('d', 'expired'),
  row('e', 'paused'),
]

describe('filtros de Mi tienda', () => {
  it('cuenta activas con las que están por vencer y deja las vencidas solo en todas', () => {
    expect(storeFilterCounts(listings)).toEqual({ all: 5, active: 2, paused: 2 })
    expect(visibleListings(listings, 'active').map((item) => item.id)).toEqual(['a', 'b'])
    expect(visibleListings(listings, 'paused').map((item) => item.id)).toEqual(['c', 'e'])
  })
})

describe('selección', () => {
  it('al filtrar quita ids que ya no se ven', () => {
    expect([...pruneSelectedIds(['a', 'c', 'd'], ['c', 'e'])]).toEqual(['c'])
  })

  it('seleccionar todas solo toca las visibles', () => {
    const next = setVisibleSelected(new Set(['d']), ['a', 'b'], true)
    expect([...next].sort()).toEqual(['a', 'b', 'd'])
    expect(selectionState(new Set(['a']), ['a', 'b'])).toBe('some')
    expect(selectionState(next, ['a', 'b'])).toBe('all')
  })

  it('shift marca el rango continuo', () => {
    const next = selectRangeIds(['a', 'b', 'c', 'd'], 'b', 'd', new Set(['a']))
    expect([...next]).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('getBulkTargets', () => {
  const selected = new Set(['a', 'b', 'c', 'd'])

  it('pausa solo activas y por vencer', () => {
    expect(getBulkTargets('pause', selected, listings)).toEqual(['a', 'b'])
  })

  it('activa solo pausadas', () => {
    expect(getBulkTargets('activate', selected, listings)).toEqual(['c'])
  })

  it('renovar y eliminar usan toda la selección visible', () => {
    expect(getBulkTargets('renew', selected, listings)).toEqual(['a', 'b', 'c', 'd'])
    expect(getBulkTargets('delete', ['d', 'missing'], listings)).toEqual(['d'])
  })
})

describe('cupo al activar en lote', () => {
  it('renovar pide lugar solo por pausadas y vencidas', () => {
    expect(idsNeedingActiveSlot('renew', ['a', 'c', 'd'], listings)).toEqual(['c', 'd'])
    expect(idsNeedingActiveSlot('activate', ['c', 'e'], listings)).toEqual(['c', 'e'])
  })

  it('bloquea el lote y dice cuántas caben', () => {
    expect(remainingActiveSlots(14, 15, false)).toBe(1)
    expect(remainingActiveSlots(15, 15, true)).toBeNull()
    expect(activeSlotBlockMessage(3, 1)).toBe('Puedes activar 1 publicación de 3. Pausa o elimina otras para liberar cupo.')
    expect(activeSlotBlockMessage(2, 0)).toBe('No puedes activar más publicaciones: el cupo está lleno. Puedes activar 0 de 2.')
    expect(activeSlotBlockMessage(1, 1)).toBeNull()
    expect(activeSlotBlockMessage(4, null)).toBeNull()
  })
})
