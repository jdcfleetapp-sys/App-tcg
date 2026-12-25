import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listingState, type MarketListing } from '../../services/market'
import { activeFilterCount } from './listingFilters'

const NOW = Date.parse('2026-12-25T18:00:00Z')
const DAY = 86_400_000
const listing = (ms: number, status = 'active') => ({ status, expiresAt: new Date(NOW + ms).toISOString() }) as MarketListing

describe('listingState', () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW }))
  afterEach(() => void vi.useRealTimers())

  it('recién publicada dura 14 días aunque el reloj del equipo vaya atrasado', () => {
    for (const late of [0, 1, 1500, 5 * 60_000, DAY]) {
      expect(listingState(listing(14 * DAY + late)), `${late} ms`).toEqual({ state: 'active', days: 14 })
    }
    expect(listingState(listing(14 * DAY + 1500, 'paused'))).toEqual({ state: 'paused', days: 14 })
  })

  it('después baja de día en día hasta vencer', () => {
    expect(listingState(listing(14 * DAY - 1)).days).toBe(14)
    expect(listingState(listing(13 * DAY)).days).toBe(13)
    expect(listingState(listing(3 * DAY))).toEqual({ state: 'soon', days: 3 })
    expect(listingState(listing(1))).toEqual({ state: 'soon', days: 1 })
    expect(listingState(listing(0))).toEqual({ state: 'expired', days: 0 })
  })
})

describe('activeFilterCount', () => {
  it('cuenta selectores distintos de todos y casillas marcadas', () => {
    expect(activeFilterCount(['all', 'all'])).toBe(0)
    expect(activeFilterCount(['all', 'EN', 'Jalisco'], [true, false])).toBe(3)
  })
})
