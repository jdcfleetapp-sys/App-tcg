import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import {
  gradedEmptyText,
  gradedMissing,
  gradedOverviewText,
  priceSourceLabel,
  sheetArt,
} from '@kardexia/shared/catalog/cardSheet'
import type { CardDetail } from '@kardexia/shared/catalog/tcgdex'
import { tooltipSide } from '@kardexia/shared/pricing/chartGeometry'
import { gradedAvailability } from '@kardexia/shared/pricing/gradedPrices'

const card = (tcgUsd: number | null, cmEur: number | null) =>
  ({ tcgUsd, cmEur, variants: [{ id: 'holo', tcgUsd, cmEur }] }) as unknown as CardDetail

describe('fuente del precio por idioma', () => {
  it('EN siempre es TCGplayer y ES-LATAM suma Cardmarket solo si lo usó', () => {
    expect(priceSourceLabel(card(100, 90), 'holo', 'EN')).toBe('TCGplayer')
    expect(priceSourceLabel(card(100, 90), 'holo', 'ES-LATAM')).toBe('TCGplayer + Cardmarket')
    expect(priceSourceLabel(card(100, null), 'holo', 'ES-LATAM')).toBe('TCGplayer')
    expect(priceSourceLabel(card(null, 90), 'holo', 'ES-LATAM')).toBe('Cardmarket')
  })
})

describe('arte de la ficha por idioma', () => {
  const market = 'https://tcgplayer-cdn.tcgplayer.com/product/1_200w.jpg'
  const detail = {
    imageUrl: 'https://assets.tcgdex.net/es/swsh/swsh7/215/high.webp',
    imageFallbackUrl: 'https://assets.tcgdex.net/en/swsh/swsh7/215/high.webp',
  }
  const preview = { imageUrl: detail.imageUrl, imageFallbackUrl: market }

  it('cada idioma pide primero su edición, en grande y en miniatura', () => {
    expect(sheetArt(detail, preview, 'EN').high[0]).toMatch(/\/en\/.*high\.webp$/)
    expect(sheetArt(detail, preview, 'EN').low[0]).toMatch(/\/en\/.*low\.webp$/)
    expect(sheetArt(detail, preview, 'ES-LATAM').high[0]).toMatch(/\/es\/.*high\.webp$/)
    expect(sheetArt(detail, preview, 'ES-LATAM').low[0]).toMatch(/\/es\/.*low\.webp$/)
  })

  it('si no existe el escaneo quedan la otra edición y TCGplayer', () => {
    const { low } = sheetArt(detail, preview, 'ES-LATAM')
    expect(low.some((url) => url.includes('/en/'))).toBe(true)
    expect(low).toContain(market)
    expect(sheetArt(null, null, 'EN')).toEqual({ low: [], high: [] })
  })
})

describe('gradeadas sin precio', () => {
  const ask = { available: true, medianUsd: null, sampleCount: 0 }

  it('una carta consultada y sin ventas lo dice bajo las certificadoras', () => {
    const none = gradedAvailability([{ grading_company: 'PSA', grade: '10', median_usd: null }])
    expect(gradedMissing(none)).toBe(true)
    expect(gradedOverviewText(none)).toBe('Sin precios de referencia en gradeadas para esta carta.')
    expect(gradedEmptyText(ask, 'PSA', '10', none)).toBe('Sin precio registrado en PSA para esta carta.')
  })

  it('atenúa solo las certificadoras sin precio y nombra los grados que sí tienen', () => {
    const some = gradedAvailability([
      { grading_company: 'PSA', grade: '9', median_usd: '12.5' },
      { grading_company: 'PSA', grade: '10', median_usd: 40 },
      { grading_company: 'BGS', grade: '9.5', median_usd: 0 },
      { grading_company: 'SGC', grade: '10', median_usd: 30 },
    ])
    expect(some.grades).toEqual({ PSA: ['10', '9'] })
    expect(gradedMissing(some)).toBe(false)
    expect(gradedMissing(some, 'PSA')).toBe(false)
    expect(gradedMissing(some, 'BGS')).toBe(true)
    expect(gradedOverviewText(some)).toBeNull()
    expect(gradedEmptyText(ask, 'BGS', '10', some)).toBe('Sin precio registrado en BGS para esta carta.')
    expect(gradedEmptyText(ask, 'PSA', '8', some)).toBe('Sin precio registrado en PSA 8 para esta carta. Sí hay en PSA 10, 9.')
  })

  it('no afirma que falten precios si nadie la ha consultado o la consulta falló', () => {
    const unknown = gradedAvailability([])
    expect(gradedMissing(unknown, 'PSA')).toBe(false)
    expect(gradedOverviewText(unknown)).toBe('Elige una certificadora para buscar su precio de referencia.')
    expect(gradedOverviewText(null)).toBeNull()
    expect(gradedEmptyText({ ...ask, available: false, reason: 'upstream' }, 'PSA', '10', unknown)).toMatch(/^No pude consultar/)
    expect(gradedEmptyText({ ...ask, available: false, reason: 'daily_limit' }, 'PSA', '10', unknown)).toMatch(/^Llegaste al límite/)
  })
})

describe('etiqueta flotante de la gráfica', () => {
  it('se abre a la izquierda en el último 30 %', () => {
    expect([10, 50, 69, 70, 100].map((x) => tooltipSide(x, 100))).toEqual(['right', 'center', 'center', 'left', 'left'])
  })
})
