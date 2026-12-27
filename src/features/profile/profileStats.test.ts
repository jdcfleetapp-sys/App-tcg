import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import type { BinderCardRow, BinderRow, CachePrice } from '../../services/binders'
import { FALLBACK_FX, paidPerformance, priceBinderCards, sumBinderLines, topBinderLines, type PricedBinderLine } from '../binders/binderPricing'
import { summarizeProfile, unquotedCards, withOpenBinder, withQuotes, type ProfileData } from './profileStats'

const line = (patch: Partial<PricedBinderLine>) => ({ quantity: 1, pricePaid: null, intercambio: null, ...patch }) as PricedBinderLine

const binder = (id: string): BinderRow => ({ id, name: id, share_slug: id, is_public: false, created_at: '2026-01-01' })
const card = (id: string, patch: Partial<BinderCardRow> = {}): BinderCardRow => ({
  id,
  binder_id: 'a',
  card_id: id,
  language: 'EN',
  condition: 'NM',
  variant: 'normal',
  quantity: 1,
  price_paid_mxn: null,
  grading_company: null,
  grade: null,
  cert_number: null,
  graded_value_mxn: null,
  ...patch,
})
const price = (id: string, tcg_usd: number | null, cm_eur: number | null = null): [string, CachePrice] => [
  id,
  {
    card_id: id, name_en: id, name_es: null, set_name: null, local_id: '1', rarity: null, image_url: null,
    tcg_usd, cm_eur, variants_pricing: null, updated_at: null,
  },
]

/** Lugia costó 1,000 y vale 3,000. La Energía Fuego 002/16 (`mee-002`) está en 0.02 EUR: 0.43 MXN, con centavos. */
const data: ProfileData = {
  binders: [binder('a'), binder('b')],
  cards: [card('lugia', { price_paid_mxn: 1000 }), card('otra', { binder_id: 'b' })],
  trades: 0,
  quotes: {
    cache: new Map([price('lugia', 150), price('otra', 5), price('mee-002', null, 0.02), price('sin-dato', null)]),
    identities: new Map(),
    variants: new Map(),
    fx: FALLBACK_FX,
  },
  quoted: new Set(['lugia', 'otra', 'mee-002', 'sin-dato']),
}
const open = (cards: BinderCardRow[], patch = {}) => ({
  binders: data.binders, activeId: 'a', cards, cardsReady: true, cardsFailed: false, ...patch,
})

describe('rendimiento', () => {
  it('una carta sin precio con 100 pagados no mueve la ganancia', () => {
    const cards = [...data.cards, card('sin-dato', { price_paid_mxn: 100 })]
    const before = summarizeProfile(data).performance
    const after = summarizeProfile({ ...data, cards }).performance
    expect(before).toEqual({ paidMxn: 1000, valueMxn: 3000, gainMxn: 2000, gainPct: 200, unpriced: 0 })
    expect(after).toEqual({ ...before, unpriced: 1 })

    // El mismo caso en la vista de la carpeta.
    const folder = (rows: BinderCardRow[]) => sumBinderLines(priceBinderCards(rows.filter((row) => row.binder_id === 'a'), data.quotes))
    expect(folder(data.cards).balance).toBe(2000)
    expect(folder(cards)).toMatchObject({ balance: 2000, unpriced: 1 })
  })

  it('una carta de centavos bajo MX$ 20 conserva su precio', () => {
    const lines = priceBinderCards([card('mee-002', { price_paid_mxn: 100 })], data.quotes)
    expect(lines[0]?.intercambio).toBeGreaterThan(0)
    expect(lines[0]?.intercambio).toBeLessThan(1)
  })

  it('si solo hay cartas sin precio no hay ganancia ni pérdida', () => {
    const lines = priceBinderCards([card('sin-dato', { price_paid_mxn: 100 })], data.quotes)
    expect(lines[0]).toMatchObject({ intercambio: null, efectivo: null })
    expect(sumBinderLines(lines)).toMatchObject({ balance: null, unpriced: 1 })
  })

  it('cuenta por copia y exige costo y precio mayores que cero', () => {
    expect(paidPerformance([line({ quantity: 3, pricePaid: 100, intercambio: 100 })])).toMatchObject({ paidMxn: 300, valueMxn: 300, gainMxn: 0 })
    const mixed = [line({ pricePaid: 50, intercambio: 80 }), line({ intercambio: 500 }), line({ pricePaid: 0, intercambio: 90 }), line({ quantity: 2, pricePaid: 70, intercambio: 0 })]
    expect(paidPerformance(mixed)).toEqual({ paidMxn: 50, valueMxn: 80, gainMxn: 30, gainPct: 60, unpriced: 2 })
  })
})

describe('resumen al día con la carpeta abierta', () => {
  it('refleja agregar, editar y quitar sin tocar las otras carpetas', () => {
    const edited = withOpenBinder(data, open([card('lugia', { price_paid_mxn: 1500, quantity: 2 }), card('sin-dato')]))
    const stats = summarizeProfile(edited)
    expect(stats.performance).toMatchObject({ paidMxn: 3000, valueMxn: 6000 })
    expect(stats.folders).toEqual([
      { id: 'a', name: 'a', cards: 3, valueMxn: 6000 },
      { id: 'b', name: 'b', cards: 1, valueMxn: 100 },
    ])
    const empty = summarizeProfile(withOpenBinder(data, open([])))
    expect(empty.valueMxn).toBe(100)
    expect(empty.top.map((item) => item.cardId)).toEqual(['otra'])
  })

  it('una carpeta borrada desaparece y una a medio cargar no vacía la anterior', () => {
    expect(withOpenBinder(data, open(data.cards.slice(0, 1), { binders: [binder('a')] })).cards.map((row) => row.id)).toEqual(['lugia'])
    expect(withOpenBinder(data, open([], { cardsReady: false })).cards).toHaveLength(2)
    expect(withOpenBinder(data, open(data.cards.slice(0, 1), { activeId: 'b' })).cards).toHaveLength(2)
  })

  it('una carta nueva espera su precio antes de contarse como excluida', () => {
    const added = withOpenBinder(data, open([...data.cards.slice(0, 1), card('nueva', { price_paid_mxn: 40 })]))
    expect(unquotedCards(added).map((row) => row.id)).toEqual(['nueva'])
    expect(summarizeProfile(added).performance.unpriced).toBe(0)
    const quoted = withQuotes(added, { ...data.quotes, cache: new Map([price('nueva', 4)]) }, ['nueva'])
    expect(unquotedCards(quoted)).toEqual([])
    expect(summarizeProfile(quoted).performance).toMatchObject({ paidMxn: 1040, valueMxn: 3080 })
  })
})

it('Más valiosas ordena por el total de copias y deja fuera las que no tienen precio', () => {
  const lines = [line({ id: 'x', intercambio: 100 }), line({ id: 'y', intercambio: 60, quantity: 2 }), line({ id: 'z' }), line({ id: 'cero', intercambio: 0 })]
  expect(topBinderLines(lines).map((item) => item.id)).toEqual(['y', 'x'])
})
