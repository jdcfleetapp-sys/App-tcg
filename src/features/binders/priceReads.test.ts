import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], orders: [] as string[], pages: 0 }))

/** Tabla simulada que corta en 1,000 filas, como Supabase. */
vi.mock('../../lib/supabase', () => {
  function query() {
    let window = [0, 999]
    const chain = {
      select: () => chain,
      in: () => chain,
      eq: () => chain,
      gte: () => chain,
      order: (column: string) => {
        db.orders.push(column)
        return chain
      },
      range: (from: number, to: number) => {
        window = [from, to]
        return chain
      },
      abortSignal: () => chain,
      then: (done: (result: { data: Row[]; error: null }) => unknown) => {
        db.pages += 1
        return Promise.resolve({ data: db.rows.slice(window[0], Math.min(window[1] + 1, window[0] + 1000)), error: null }).then(done)
      },
    }
    return chain
  }
  return { supabase: { from: query } }
})
vi.mock('@kardexia/shared/pricing/refreshPrices', () => ({ requestPriceRefresh: vi.fn() }))
vi.mock('@kardexia/shared/catalog/sets', async (original) => ({
  ...(await original<typeof import('../../services/sets')>()),
  listSetSeries: async () => [],
  loadSetQuotes: async () => [],
  getSetCards: async () => ({ cards: [] }),
  quoteForCard: () => ({ variants: [{ id: 'holofoil', tcgUsd: 10 }], tcgUsd: 10, rarity: null }),
  baseQuote: () => ({ tcgUsd: 10 }),
}))

import { listBinderCards } from '../../services/binders'
import { loadMonthDeltas, loadPortfolioSeries, loadPriceDeltas, orderTopGainers } from '../../services/priceHistory'
import { isNotableChange, portfolioHistoryView, priceChange } from '../../lib/priceChange'
import { refreshMissingBinderPrices, withStoredEuro, type BinderQuoteState } from './binderPricing'
import { mexicoDay } from '../../lib/mexicoDay'

const day = (ago: number) => {
  const today = mexicoDay()
  const cutoff = new Date(`${today}T12:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - ago)
  return cutoff.toISOString().slice(0, 10)
}
const point = (cardId: string, ago: number, en: number, latam: number): Row => ({
  card_id: cardId,
  variant: 'normal',
  recorded_at: day(ago),
  base_en_mxn: en,
  latam_mxn: latam,
})
const filler = (count: number) => Array.from({ length: count }, (_, index) => point(`relleno-${index}`, 35, 1, 1))

beforeEach(() => {
  db.rows = []
  db.orders = []
  db.pages = 0
})

describe('lecturas de más de 1,000 filas', () => {
  it('trae la carpeta completa, con un orden que no se repite entre páginas', async () => {
    db.rows = Array.from({ length: 2500 }, (_, index) => ({ id: `f${index}`, binder_id: 'a', card_id: 'x', quantity: 1 }))
    const cards = await listBinderCards('a')
    expect(new Set(cards.map((card) => card.id)).size).toBe(2500)
    expect(db.pages).toBe(3)
    expect(db.orders.slice(0, 2)).toEqual(['created_at', 'id'])
  })

  it('el cambio de la carpeta usa el precio de hoy aunque quede después de la fila 1,000', async () => {
    db.rows = [point('meta', 35, 100, 80), ...filler(1200), point('meta', 0, 150, 120)]
    const series = await loadPortfolioSeries([{ cardId: 'meta', variant: 'normal', language: 'EN', quantity: 2 }])
    expect(priceChange(portfolioHistoryView(series, '3M').points)).toEqual({ deltaMxn: 100, deltaPct: 50 })
  })

  it('las subidas también leen todas las páginas', async () => {
    db.rows = [point('sube', 0, 30, 30), ...filler(1200), point('sube', 7, 20, 20)]
    expect((await loadPriceDeltas(['sube'], 'EN')).get('sube')).toEqual({ deltaMxn: 10, deltaPct: 50 })
  })
})

describe('chip de 7 días', () => {
  it('compara contra hace 7 días, no contra ayer, y calla si falta ese precio', async () => {
    // Del más nuevo al más viejo, como los pide la consulta.
    db.rows = [point('a', 0, 110, 90), point('a', 1, 109, 89), point('a', 8, 100, 80), point('nueva', 0, 50, 40), point('nueva', 2, 40, 30)]
    const deltas = await loadPriceDeltas(['a', 'nueva'], 'EN')
    expect(deltas.get('a')).toEqual({ deltaMxn: 10, deltaPct: 10 })
    expect(deltas.has('nueva')).toBe(false)
  })

  it('oculta lo que mueve el tipo de cambio y no lo cuenta como subida', () => {
    expect(isNotableChange({ deltaMxn: -5, deltaPct: -0.1 })).toBe(false)
    expect(isNotableChange({ deltaMxn: -0.9, deltaPct: -30 })).toBe(false)
    expect(isNotableChange({ deltaMxn: -1, deltaPct: -1 })).toBe(true)
    const cards = Array.from({ length: 9 }, (_, index) => ({ id: String(index) }))
    const deltas = new Map(cards.map((card, index) => [card.id, { deltaMxn: 10 - index, deltaPct: index === 0 ? 0.2 : 5 }]))
    expect(orderTopGainers(cards, deltas)?.map((card) => card.id)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '0'])
  })
})

describe('variación de 30 días por carta', () => {
  it('compara contra hace 30 días y omite la que no tiene historial', async () => {
    db.rows = [point('sube', 35, 100, 80), point('sube', 1, 130, 100), point('sube', 0, 150, 120), point('nueva', 0, 50, 40)]
    const line = (cardId: string) => ({ cardId, variant: 'holofoil', language: 'ES-LATAM' as const })
    const deltas = await loadMonthDeltas([line('sube'), line('nueva')])
    expect(deltas.get('sube')).toEqual({ deltaMxn: 40, deltaPct: 50 })
    expect(deltas.has('nueva')).toBe(false)
  })
})

describe('precio por idioma en el historial', () => {
  it('JP usa el precio base y ES-LATAM el suyo', async () => {
    db.rows = [point('ja:SV2a-025', 35, 100, 70), point('ja:SV2a-025', 0, 200, 140)]
    const line = { cardId: 'ja:SV2a-025', variant: 'normal', quantity: 1 }
    const prices = async (language: 'JP' | 'ES-LATAM') => (await loadPortfolioSeries([{ ...line, language }]))[0]?.points.map((row) => row.mxn)
    expect(await prices('JP')).toEqual([100, 200])
    expect(await prices('ES-LATAM')).toEqual([70, 140])
  })
})

describe('cm_eur guardado al recalcular', () => {
  it('se conserva en la variante base y no pisa uno más reciente', () => {
    const fresh = [{ id: 'holofoil', tcgUsd: 10, cmEur: null }, { id: 'reverse-holofoil', tcgUsd: 4, cmEur: null }]
    expect(withStoredEuro(fresh, 8).map((variant) => variant.cmEur)).toEqual([8, null])
    expect(withStoredEuro([{ ...fresh[0], cmEur: 9 }], 8)[0].cmEur).toBe(9)
  })

  it('llega a la variante recién cotizada', async () => {
    const row = { card_id: 'sv1-1', name_en: 'X', name_es: null, set_name: null, local_id: '1', rarity: null, image_url: null, tcg_usd: null, cm_eur: 8, variants_pricing: null, updated_at: null }
    const state = {
      cache: new Map([['sv1-1', row]]),
      identities: new Map(),
      variants: new Map([['sv1-1', [{ id: 'holofoil', tcgUsd: null, cmEur: null }]]]),
      fx: { usdToMxn: 20, eurToMxn: 22 },
    } as unknown as BinderQuoteState
    const card = { id: 'f', binder_id: 'a', card_id: 'sv1-1', language: 'ES-LATAM', condition: 'NM', variant: 'holofoil', quantity: 1 }
    const next = await refreshMissingBinderPrices([card as never], state)
    expect(next.variants.get('sv1-1')).toEqual([{ id: 'holofoil', tcgUsd: 10, cmEur: 8 }])
  })
})
