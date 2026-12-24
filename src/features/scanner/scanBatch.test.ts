import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  applyTodayPrice,
  forgetScanBatch,
  languageForCard,
  paidOf,
  recallScanBatch,
  rememberScanBatch,
  saveScanItems,
  todayPrice,
  type ScanItem,
} from './scanBatch'

const item = (id: string, patch: Partial<ScanItem> = {}): ScanItem => ({
  id,
  status: 'ready',
  previewUrl: `blob:${id}`,
  message: '',
  read: null,
  candidates: [],
  selectedId: `carta-${id}`,
  confidence: 'high',
  priceMxn: null,
  variants: [],
  language: 'EN',
  condition: 'NM',
  variant: 'normal',
  quantity: 1,
  ...patch,
})

describe('guardar el lote', () => {
  it('si una carta falla, al reintentar solo se guardan las que faltaban', async () => {
    let tray = [item('a'), item('b'), item('c')]
    const stored: string[] = []
    let offline = true
    const run = () =>
      saveScanItems(
        tray,
        async (card) => {
          if (card.id === 'b' && offline) throw new Error('sin red')
          stored.push(card.id)
        },
        (card) => {
          tray = tray.filter((row) => row.id !== card.id)
        },
      )

    await expect(run()).rejects.toThrow('sin red')
    expect(tray.map((card) => card.id)).toEqual(['b', 'c'])

    offline = false
    await run()
    expect(stored).toEqual(['a', 'b', 'c'])
    expect(tray).toEqual([])
  })
})

describe('idioma al elegir otra carta', () => {
  it('una carta japonesa queda en JP', () => {
    expect(languageForCard('ja:SV2a-025', 'EN', 'ES-LATAM')).toBe('JP')
  })

  it('al volver a una occidental deja de ser JP, y si no era JP se respeta', () => {
    expect(languageForCard('sv3pt5-25', 'JP', 'ES-LATAM')).toBe('ES-LATAM')
    expect(languageForCard('sv3pt5-25', 'EN', 'ES-LATAM')).toBe('EN')
  })
})

describe('recuperar el lote después de iniciar sesión', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('conserva las cartas listas, sin la foto, durante 30 minutos', () => {
    const data = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    })
    vi.useFakeTimers()
    rememberScanBatch([item('a', { quantity: 3 }), item('b', { status: 'reading', selectedId: null })])
    expect(recallScanBatch()).toEqual([item('a', { quantity: 3, previewUrl: '' })])

    vi.advanceTimersByTime(31 * 60 * 1000)
    expect(recallScanBatch()).toEqual([])

    rememberScanBatch([item('a')])
    forgetScanBatch()
    expect(data.size).toBe(0)
  })
})

describe('costo pagado del lote', () => {
  const fx = { usdToMxn: 20, eurToMxn: 21 }
  const priced = (id: string, patch: Partial<ScanItem> = {}) =>
    item(id, { rarity: 'Rare', variants: [{ id: 'normal', label: 'Normal', priceMxn: 200, tcgUsd: 10, cmEur: null }], ...patch })

  it('usa el precio de hoy en todas menos las que ya tienen costo o no tienen precio', () => {
    const lot = applyTodayPrice([priced('a'), priced('b', { paid: '50' }), item('c')], fx)
    expect(lot.map((card) => paidOf(card, fx))).toEqual([todayPrice(priced('a'), fx), 50, null])
    expect(todayPrice(priced('a'), fx)).toBeGreaterThan(0)
  })

  it('sigue a la condición hasta que se edita a mano', () => {
    const [card] = applyTodayPrice([priced('a')], fx)
    const played = { ...card!, condition: 'MP' as const }
    expect(paidOf(played, fx)).toBeLessThan(paidOf(card!, fx) as number)
    expect(paidOf({ ...played, paidToday: false, paid: '80' }, fx)).toBe(80)
    expect(paidOf({ ...played, paidToday: false, paid: 'x' }, fx)).toBe('invalid')
  })
})
