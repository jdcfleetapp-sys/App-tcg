import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  applyTodayPrice,
  batchCounts,
  batchNotice,
  batchTotal,
  chooseCard,
  replaceWithCards,
  forgetScanBatch,
  languageForCard,
  lastScanGroup,
  leaveWarning,
  paidOf,
  recallScanBatch,
  rememberScanBatch,
  saveScanItems,
  settlePage,
  todayPrice,
  withoutScanGroup,
  type ScanItem,
} from './scanBatch'
import type { ScanRead } from './matchScan'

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

describe('cambiar una carta desde el buscador', () => {
  const lunala = { ...(item('x').candidates[0] ?? {}), id: '30th-080', setId: '30th', name: 'Lunala' } as ScanItem['candidates'][number]

  it('reemplaza esa ranura, conserva su foto, quita Revisar y actualiza el total', () => {
    const wrong = item('b', { confidence: 'review', selectedId: 'cel25-15', previewUrl: 'blob:recorte', priceMxn: 900, quantity: 2, condition: 'LP', scanGroupId: 'p1' })
    const lot = [item('a', { priceMxn: 100 }), wrong, item('c', { priceMxn: 50 })]
    const total = batchTotal(lot)
    const chosen = lot.map((card) => (card.id === 'b' ? chooseCard(card, lunala, 'ES-LATAM') : card))
    expect(chosen.map((card) => card.id)).toEqual(['a', 'b', 'c'])
    expect(chosen[1]).toMatchObject({ previewUrl: 'blob:recorte', selectedId: '30th-080', confidence: 'high', status: 'ready', chosen: true, quantity: 2, condition: 'LP', scanGroupId: 'p1', priceMxn: null })
    expect(chosen[1]!.candidates[0]).toBe(lunala)
    expect(batchCounts(lot).alerts - batchCounts(chosen).alerts).toBe(1)
    expect(batchTotal(chosen)).toBe(total - 1800)
    expect(batchTotal(chosen.map((card) => (card.id === 'b' ? { ...card, priceMxn: 30 } : card)))).toBe(total - 1800 + 60)
  })

  it('también arregla una ranura ilegible', () => {
    const lot = [item('a', { status: 'error', selectedId: null, candidates: [], confidence: 'review', message: 'No pude leer esta carta.' })]
    expect(batchCounts(lot.map((card) => chooseCard(card, lunala, 'EN')))).toEqual({ cards: 1, alerts: 0 })
  })
})

describe('dos hojas en análisis a la vez', () => {
  it('las cartas ocupan el lugar de su foto y deshacer quita la hoja más reciente', () => {
    const lot = [item('foto1', { status: 'reading', scanGroupId: 'p1', fromPage: true }), item('foto2', { status: 'reading', scanGroupId: 'p2', fromPage: true })]
    const second = replaceWithCards(lot, 'foto2', [item('c', { scanGroupId: 'p2' })])
    const both = replaceWithCards(second, 'foto1', [item('a', { scanGroupId: 'p1' }), item('b', { scanGroupId: 'p1' })])
    expect(both.map((card) => card.id)).toEqual(['a', 'b', 'c'])
    expect(lastScanGroup(both)?.id).toBe('p2')
  })
})

describe('contador de la píldora', () => {
  const unreadable = (id: string, group: string) => item(id, { status: 'error', selectedId: null, confidence: 'review', scanGroupId: group })
  const doubtful = (id: string, group: string) => item(id, { confidence: 'review', scanGroupId: group })

  it('18 dudosas y una ilegible son 19 cartas con 19 avisos', () => {
    const lot = [...Array.from({ length: 18 }, (_, index) => doubtful(`d${index}`, 'p1')), unreadable('x', 'p2')]
    expect(batchCounts(lot)).toEqual({ cards: 19, alerts: 19 })
  })

  it('nunca hay más avisos que cartas tras varias tomas, ediciones y deshacer', () => {
    const check = (items: ScanItem[]) => {
      const { cards, alerts } = batchCounts(items)
      expect(alerts).toBeLessThanOrEqual(cards)
      return { cards, alerts }
    }
    let lot = [doubtful('a', 'p1'), unreadable('b', 'p1'), item('c', { scanGroupId: 'p1', quantity: 3 })]
    expect(check(lot)).toEqual({ cards: 5, alerts: 2 })
    lot = [...lot, item('foto', { status: 'reading', selectedId: null, confidence: 'review', scanGroupId: 'p2' })]
    expect(check(lot)).toEqual({ cards: 5, alerts: 2 })
    // Una ficha repetida por error, una sin coincidencia y una cantidad inválida cuentan una vez cada una.
    lot = [...lot.slice(0, 3), doubtful('d', 'p2'), doubtful('d', 'p2'), item('e', { selectedId: null, scanGroupId: 'p2' }), doubtful('f', 'p2')]
    lot = lot.map((card) => (card.id === 'f' ? { ...card, quantity: 0 } : card))
    expect(check(lot)).toEqual({ cards: 8, alerts: 5 })
    lot = lot.map((card) => (card.id === 'a' ? { ...card, confidence: 'high' } : card))
    expect(check(lot)).toEqual({ cards: 8, alerts: 4 })
    expect(check(withoutScanGroup(lot, 'p2'))).toEqual({ cards: 5, alerts: 1 })
    expect(check([])).toEqual({ cards: 0, alerts: 0 })
  })
})

describe('deshacer el último escaneo', () => {
  const lot = [
    item('a', { scanGroupId: 'p1', fromPage: true }),
    item('b', { scanGroupId: 'c1' }),
    item('c', { scanGroupId: 'p2', fromPage: true }),
    item('d', { scanGroupId: 'p2', fromPage: true }),
  ]

  it('quita solo las cartas del disparo más reciente, y luego el anterior', () => {
    expect(lastScanGroup(lot)).toEqual({ id: 'p2', fromPage: true })
    const once = withoutScanGroup(lot, 'p2')
    expect(once.map((card) => card.id)).toEqual(['a', 'b'])
    expect(lastScanGroup(once)).toEqual({ id: 'c1', fromPage: false })
    expect(withoutScanGroup(once, 'c1').map((card) => card.id)).toEqual(['a'])
  })

  it('si ya se borró una carta de la toma, quita las que quedan', () => {
    const rest = lot.filter((card) => card.id !== 'd')
    expect(withoutScanGroup(rest, lastScanGroup(rest)!.id).map((card) => card.id)).toEqual(['a', 'b'])
  })

  it('sin disparos no hay nada que deshacer', () => {
    expect(lastScanGroup([])).toBeNull()
    expect(lastScanGroup([item('a')])).toBeNull()
  })
})

describe('lecturas de una misma página', () => {
  let next = 0
  const read = (patch: Partial<ScanRead> = {}): ScanRead => ({
    game: 'pokemon', name: 'Eevee', number: String((next += 1)), totalInSet: 161, setCode: null, hp: null, firstAttack: null,
    visualRarity: null, stamp: null, language: 'ES-LATAM', nameJa: null, remaining: null, unlimited: true, ...patch,
  })
  const languages = (reads: ScanRead[]) => settlePage(reads).map((card) => card.language)

  it('el idioma de la mayoría completa los dudosos', () => {
    expect(languages([read(), read(), read({ language: 'EN', languageUnsure: true }), read({ language: null })])).toEqual(Array(4).fill('ES-LATAM'))
  })

  it('Meowth y Kangaskhan sin texto legible toman el español de su página', () => {
    const reads = [read({ name: 'Meowth', language: null }), read({ name: 'Kangaskhan', language: null }), read({ name: 'Ditto' }), read()]
    expect(languages(reads)).toEqual(Array(4).fill('ES-LATAM'))
  })

  it('no pisa una carta claramente en inglés ni una japonesa', () => {
    const reads = [read(), read(), read(), read({ language: 'EN' }), read({ language: 'JP', languageUnsure: true }), read({ language: null, nameJa: 'ピカチュウ' })]
    expect(languages(reads)).toEqual(['ES-LATAM', 'ES-LATAM', 'ES-LATAM', 'EN', 'JP', null])
  })

  it('sin mayoría clara no cambia nada', () => {
    // Dos de tres no llega al 75 %: puede ser una carpeta mixta.
    expect(languages([read(), read(), read({ language: 'EN' }), read({ language: 'EN', languageUnsure: true })])).toEqual(['ES-LATAM', 'ES-LATAM', 'EN', 'EN'])
    expect(languages([read(), read({ language: 'EN' }), read({ language: null })])).toEqual(['ES-LATAM', 'EN', null])
    expect(languages([read(), read({ language: null })])).toEqual(['ES-LATAM', null])
  })

  it('una lectura repetida queda por revisar; la primera y las ilegibles no se confunden', () => {
    const reads = [read({ number: '116' }), read({ number: '116' }), read({ name: '', number: null }), read({ name: '', number: null })]
    expect(settlePage(reads).map((card) => Boolean(card.unsure))).toEqual([false, true, false, false])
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

describe('batchNotice', () => {
  const page = (group: string, count: number, patch: Partial<ScanItem> = {}) =>
    Array.from({ length: count }, (_, index) => item(`${group}-${index}`, { scanGroupId: group, fromPage: true, ...patch }))

  it('una sola toma dice cuántas cartas encontró', () => {
    expect(batchNotice(page('a', 1))).toBe('Encontré 1 carta. Revísala antes de guardar.')
    expect(batchNotice(page('a', 8))).toBe('Encontré 8 cartas. Compáralas con tu página antes de guardar.')
    expect(batchNotice([item('x', { scanGroupId: 'x', quantity: 2 })])).toBe('Encontré 2 cartas. Revísalas antes de guardar.')
  })

  it('con varias páginas dice el total del lote, no el de la última', () => {
    const lot = [...page('a', 8), ...page('b', 8), ...page('c', 1), ...page('d', 8)]
    expect(batchNotice(lot)).toBe('Lote con 25 cartas (4 páginas). Revísalas antes de guardar.')
  })

  it('baja al quitar cartas y sube con la cantidad, igual que el botón', () => {
    const lot = [...page('a', 2), ...page('b', 1)]
    expect(batchNotice(lot.slice(1))).toBe('Lote con 2 cartas (2 páginas). Revísalas antes de guardar.')
    expect(batchNotice(lot.slice(2))).toBe('Encontré 1 carta. Revísala antes de guardar.')
    expect(batchNotice(lot.map((entry) => ({ ...entry, quantity: 2 })))).toContain('Lote con 6 cartas')
  })

  it('menciona las dudosas y no llama página a una carta suelta', () => {
    const lot = [...page('a', 3, { confidence: 'review' }), ...page('b', 5)]
    expect(batchNotice(lot)).toBe('Lote con 8 cartas (2 páginas), 3 por revisar. Compruébalas antes de guardar.')
    expect(batchNotice([...page('a', 3), item('x', { scanGroupId: 'x' })])).toBe('Lote con 4 cartas (2 tomas). Revísalas antes de guardar.')
  })

  it('no cuenta lo que sigue leyéndose ni lo ilegible', () => {
    expect(batchNotice([item('x', { status: 'reading', selectedId: null }), item('y', { status: 'error', selectedId: null })])).toBe('')
  })
})

describe('salir del escáner', () => {
  it('con el lote vacío sale directo', () => {
    expect(leaveWarning([])).toBeNull()
  })

  it('con una carta o más pide confirmar y dice cuántas se pierden', () => {
    expect(leaveWarning([item('a')])).toBe('Se descarta la carta escaneada que no has guardado.')
    expect(leaveWarning([item('a', { quantity: 2 }), item('b')])).toContain('3 cartas')
  })

  it('una foto que todavía se analiza también cuenta', () => {
    expect(leaveWarning([item('a', { status: 'reading', selectedId: null })])).toContain('analizando')
    expect(leaveWarning([], 1)).toContain('analizando')
  })
})
