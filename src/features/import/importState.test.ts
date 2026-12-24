import { describe, expect, it } from 'vitest'
import { parseCsv } from '../../lib/csv'
import { FX_FALLBACK } from '../../lib/currency'
import type { CardHit } from '../../services/tcgdex'
import { blankRow } from './importRows'
import { copyOf, doubtsOf, groupOf, itemFromMatch, pendingCsv, type ImportItem, type ImportOptions } from './importState'

const hit = { id: 'sv03.5-001', name: 'Bulbasaur' } as CardHit
const item = (patch: Partial<ImportItem> = {}, row = {}): ImportItem => ({
  ...itemFromMatch({ row: { ...blankRow(0, '1 Bulbasaur'), name: 'Bulbasaur', ...row }, candidates: [hit], suggestedId: hit.id, certain: true }),
  ...patch,
})
const both = [{ id: 'normal', tcgUsd: 1, cmEur: null }, { id: 'reverse-holofoil', tcgUsd: 3, cmEur: null }]
const options: ImportOptions = {
  language: 'EN', currency: 'USD', marketForUnpaid: false, fx: { ...FX_FALLBACK, usdToMxn: 20, eurToMxn: 21, source: 'live' },
}

describe('grupos de la vista previa', () => {
  it('lista solo si carta y variante son seguras', () => {
    expect(groupOf(item(), [both[0]!])).toBe('ready')
    expect(groupOf(item(), both)).toBe('confirm')
    expect(groupOf(item({}, { variant: 'reverse-holofoil' }), both)).toBe('ready')
    expect(groupOf(item({}, { variant: 'holofoil' }), both)).toBe('confirm')
    expect(groupOf(item({ certain: false }), [])).toBe('confirm')
    expect(groupOf(item({ confirmed: true }), both)).toBe('ready')
    expect(groupOf(item({ confirmed: true, choiceId: null }), both)).toBe('confirm')
  })

  it('sin candidatas, con problema o descartada queda entre las no encontradas', () => {
    expect(groupOf(item({ candidates: [] }), [])).toBe('missing')
    expect(groupOf(item({}, { problem: 'Cantidad 0' }), [])).toBe('missing')
    expect(groupOf(item({ discarded: true }), [])).toBe('missing')
  })

  it('un aviso del archivo pide confirmación', () => {
    expect(doubtsOf(item({}, { notes: ['Acabado raro'] }), [])).toEqual(['Acabado raro'])
  })
})

describe('costo al importar', () => {
  const facts = { variants: both, rarity: 'Rare' }
  it('convierte el del archivo, y el precio de hoy solo llena los vacíos si se pide', () => {
    const paid = item({}, { paid: { amount: 2, currency: null } })
    expect(copyOf(paid, facts, { ...options, marketForUnpaid: true }).pricePaidMxn).toBe(40)
    expect(copyOf(item(), facts, options).pricePaidMxn).toBeNull()
    const today = copyOf(item(), facts, { ...options, marketForUnpaid: true })
    expect(today.pricePaidMxn).toBe(today.todayMxn)
    expect(today.todayMxn).toBeGreaterThan(0)
  })

  it('una graduada no toma el precio de la carta suelta', () => {
    const slab = item({}, { gradingCompany: 'PSA', grade: '10' })
    expect(copyOf(slab, facts, { ...options, marketForUnpaid: true }).pricePaidMxn).toBeNull()
  })
})

it('el CSV de pendientes devuelve las columnas originales y el motivo', () => {
  const lost = item({ candidates: [], choiceId: null }, { cells: ['Mew, el raro', '2'] })
  expect(parseCsv(pendingCsv([lost], ['Nombre', 'Cantidad']))).toEqual([['Nombre', 'Cantidad', 'Motivo'], ['Mew, el raro', '2', 'No está en el catálogo']])
})
