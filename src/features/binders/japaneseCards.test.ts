import { describe, expect, it, vi } from 'vitest'

// El cliente del navegador pide variables de entorno al cargarse y aquí no se usa la red.
vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import { findSameCopy } from '../../context/activeBinder'
import { calculateCardPrices } from '../../engine/priceEngine'
import { mapCard } from '../../services/binders'
import { lineFrom } from './binderPricing'

const fx = { usdToMxn: 20, eurToMxn: 22, usdRates: { USD: 1, MXN: 20, ARS: 1, CLP: 1, COP: 1, PEN: 1 }, source: 'live' as const }

const stored = {
  id: 'fila',
  binder_id: 'carpeta',
  card_id: 'ja:SV2a-025',
  language: 'JP',
  condition: 'NM',
  variant: 'normal',
  quantity: 2,
  price_paid_mxn: null,
  grading_company: null,
  grade: null,
  cert_number: null,
  graded_value_mxn: null,
}

const copy = {
  cardId: 'ja:SV2a-025',
  language: 'JP' as const,
  condition: 'NM' as const,
  variant: 'normal',
  gradingCompany: null,
  grade: null,
}

describe('cartas japonesas en carpetas', () => {
  it('conservan su idioma al leerlas de la base', () => {
    expect(mapCard(stored).language).toBe('JP')
    expect(mapCard({ ...stored, language: 'ES-LATAM' }).language).toBe('ES-LATAM')
    expect(mapCard({ ...stored, language: 'EN' }).language).toBe('EN')
    expect(mapCard({ ...stored, language: 'KO' }).language).toBeNull()
  })

  it('usan el precio base del mercado, sin el ajuste de LATAM', () => {
    const variants = [{ id: 'normal', tcgUsd: 10, cmEur: null }]
    const line = lineFrom(mapCard(stored), undefined, undefined, variants, fx)
    const quote = calculateCardPrices({ tcgUsd: 10, cmEur: null, usdToMxn: 20, eurToMxn: 22, rarity: '', condition: 'NM', language: 'ES-LATAM' })
    expect(line.language).toBe('JP')
    expect(line.intercambio).toBe(200)
    expect(quote.intercambio).toBe(170)
  })

  it('suman copias a la misma fila y no crean otra', () => {
    const cards = [mapCard(stored)]
    expect(findSameCopy(cards, 'carpeta', copy)?.id).toBe('fila')
  })

  it('otra copia distinta sí lleva su propia fila', () => {
    const cards = [mapCard(stored)]
    expect(findSameCopy(cards, 'otra', copy)).toBeNull()
    expect(findSameCopy(cards, 'carpeta', { ...copy, language: 'EN' })).toBeNull()
    expect(findSameCopy(cards, 'carpeta', { ...copy, condition: 'LP' })).toBeNull()
    expect(findSameCopy(cards, 'carpeta', { ...copy, gradingCompany: 'PSA', grade: '10' })).toBeNull()
  })
})
