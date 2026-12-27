import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { activeFilterCount, matchesPlaceFilter } from '../../../../packages/shared/src/market/listingFilters.ts'
import { isPublicSealedOffer, visibleSealedOffers, type SealedOffer } from '../../../../packages/shared/src/market/sealedOffers.ts'
import { sellerStoreTotals } from '../../../../packages/shared/src/market/sellerStats.ts'
import { visibleStores } from '../../../../packages/shared/src/market/storeFilters.ts'
import type { StoreSummary } from '../../../../packages/shared/src/types/stores.ts'

const offer = (patch: Partial<SealedOffer>): SealedOffer => ({
  id: '1',
  setName: '151',
  productName: 'ETB 151',
  productType: 'ETB',
  language: 'ES-LATAM',
  packsCount: 9,
  msrpMxn: null,
  bestPriceMxn: 900,
  storeName: 'Amazon MX',
  affiliateUrl: 'https://www.amazon.com.mx/dp/example',
  imageUrl: null,
  countryCode: 'MX',
  priority: 'normal',
  inStock: true,
  updatedAt: '2026-12-01',
  sellerBadge: null,
  fulfillmentType: 'amazon_mx',
  releaseDate: null,
  restockedAt: null,
  ...patch,
})

describe('filtros de Mercado', () => {
  it('cuenta los filtros activos', () => {
    assert.equal(activeFilterCount(['all', 'ETB', 'all'], [true]), 2)
  })

  it('filtra por estado y entrega', () => {
    const listing = { state: 'Jalisco', city: 'Guadalajara', deliveryPersonal: true, deliveryShipping: false, deliveryPickup: false }
    assert.equal(matchesPlaceFilter(listing, { state: 'Jalisco', city: 'all', delivery: 'personal' }), true)
    assert.equal(matchesPlaceFilter(listing, { state: 'Jalisco', city: 'all', delivery: 'shipping' }), false)
  })

  it('deja fuera ofertas que no son Amazon MX ni tienda verificada', () => {
    assert.equal(isPublicSealedOffer(offer({})), true)
    assert.equal(isPublicSealedOffer(offer({ fulfillmentType: 'full', storeName: 'Otra fuente' })), false)
    const visible = visibleSealedOffers(
      [offer({ id: 'a' }), offer({ id: 'b', fulfillmentType: 'official_store', storeName: 'Otra fuente' })],
      { query: '', store: 'all', type: 'all', language: 'all', state: 'all', delivery: 'all', showSoldOut: false, sort: 'per-pack' },
    )
    assert.deepEqual(visible.map((row) => row.id), ['a'])
  })

  it('filtra tiendas por estado', () => {
    const stores: StoreSummary[] = [
      { sellerId: '1', slug: 'norte', name: 'Norte', photoUrl: null, city: 'Monterrey', state: 'Nuevo León', ships: true, meetsInPerson: false, listings: 2, lastListingAt: null },
      { sellerId: '2', slug: 'centro', name: 'Centro', photoUrl: null, city: 'CDMX', state: 'Ciudad de México', ships: false, meetsInPerson: true, listings: 1, lastListingAt: null },
    ]
    assert.deepEqual(
      visibleStores(stores, { query: '', state: 'nuevo leon', delivery: 'all', active: false }, 'name').map((store) => store.slug),
      ['norte'],
    )
  })

  it('oculta tiendas con 0 publicaciones activas', () => {
    const stores: StoreSummary[] = [
      { sellerId: '1', slug: 'norte', name: 'Norte', photoUrl: null, city: 'Monterrey', state: 'Nuevo León', ships: true, meetsInPerson: false, listings: 2, lastListingAt: null },
      { sellerId: '2', slug: 'vacia', name: 'Vacía', photoUrl: null, city: 'CDMX', state: 'Ciudad de México', ships: false, meetsInPerson: true, listings: 0, lastListingAt: null },
    ]
    assert.deepEqual(
      visibleStores(stores, { query: '', state: 'all', delivery: 'all', active: false }, 'name').map((store) => store.slug),
      ['norte'],
    )
  })
})

describe('totales de tienda', () => {
  it('suma vistas, clics y publicaciones activas', () => {
    const totals = sellerStoreTotals(
      { total_views: 12, total_whatsapp_clicks: 3, total_link_clicks: 4 },
      [
        { status: 'active', expiresAt: '2099-01-01T00:00:00.000Z' },
        { status: 'paused', expiresAt: '2099-01-01T00:00:00.000Z' },
        { status: 'active', expiresAt: '2020-01-01T00:00:00.000Z' },
      ],
    )
    assert.deepEqual(totals, { views: 12, whatsappClicks: 3, linkClicks: 4, active: 1 })
  })
})
