import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FX_FALLBACK, type FxRates } from '../../lib/currency'

const db = vi.hoisted(() => ({ insertBinderCards: vi.fn(), patchBinderCard: vi.fn() }))
vi.mock('../../services/binders', () => ({ BINDER_CARD_BATCH: 120, insertBinderCards: db.insertBinderCards }))
vi.mock('../binders/binderEdits', () => ({ patchBinderCard: db.patchBinderCard }))

import type { BinderCardRow } from '../../services/binders'
import { buildImportPlan, paidInMxn, runImportPlan, type ImportCopy } from './importPlan'

const fx: FxRates = { ...FX_FALLBACK, usdToMxn: 18.5, usdRates: { ...FX_FALLBACK.usdRates, MXN: 18.5 }, source: 'live' }
const copy = (patch: Partial<ImportCopy> = {}): ImportCopy => ({
  cardId: 'sv03.5-001', language: 'EN', condition: 'NM', variant: 'normal', quantity: 1, gradingCompany: null, grade: null,
  certNumber: null, pricePaidMxn: null, ...patch,
})
const saved = (patch: Partial<BinderCardRow> = {}): BinderCardRow => ({
  id: 'fila', binder_id: 'c', card_id: 'sv03.5-001', language: 'EN', condition: 'NM', variant: 'normal', quantity: 3,
  price_paid_mxn: 100, grading_company: null, grade: null, cert_number: null, graded_value_mxn: null, ...patch,
})

describe('paidInMxn', () => {
  it('convierte USD con la tasa y deja MXN tal cual', () => {
    expect(paidInMxn({ amount: 10, currency: 'USD' }, 'MXN', fx)).toBe(185)
    expect(paidInMxn({ amount: 10, currency: null }, 'USD', fx)).toBe(185)
    expect(paidInMxn({ amount: 123.45, currency: 'MXN' }, 'USD', fx)).toBe(123.45)
    expect(paidInMxn(null, 'USD', fx)).toBeNull()
  })
})

describe('buildImportPlan', () => {
  it('suma a la fila que ya existe y promedia el costo según las copias', () => {
    const plan = buildImportPlan([copy({ pricePaidMxn: 200 }), copy({ cardId: 'otra' })], [saved()], 'c', 'sum')
    expect(plan.updates).toEqual([{ id: 'fila', quantity: 4, pricePaidMxn: 125 }])
    expect(plan.inserts.map((row) => row.cardId)).toEqual(['otra'])
  })

  it('omite las que ya existen y dice cuántas', () => {
    expect(buildImportPlan([copy({ quantity: 2 })], [saved()], 'c', 'skip')).toEqual({ inserts: [], updates: [], skipped: 2 })
  })

  it('junta filas repetidas del archivo y separa idioma, condición, variante y grado', () => {
    const plan = buildImportPlan(
      [copy(), copy({ quantity: 2 }), copy({ language: 'ES-LATAM' }), copy({ condition: 'LP' }), copy({ variant: 'holofoil' }), copy({ gradingCompany: 'PSA', grade: '10' })],
      [], 'c', 'sum',
    )
    expect(plan.inserts.map((row) => row.quantity)).toEqual([3, 1, 1, 1, 1])
  })

  it('reconoce la variante base de los registros viejos', () => {
    const plan = buildImportPlan([copy({ variant: 'holofoil' })], [saved()], 'c', 'sum', (_id, variant) => (variant === 'normal' ? 'holofoil' : variant))
    expect(plan.updates).toHaveLength(1)
  })
})

describe('runImportPlan', () => {
  beforeEach(() => vi.resetAllMocks())

  it('guarda por lotes de 120 y, si uno falla, reintentar sigue desde ahí', async () => {
    const plan = buildImportPlan(Array.from({ length: 250 }, (_, index) => copy({ cardId: `c-${index}` })), [], 'c', 'sum')
    db.insertBinderCards.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('red'))
    await expect(runImportPlan(plan, () => undefined)).rejects.toThrow('red')
    expect(plan.inserts).toHaveLength(130)
    db.insertBinderCards.mockResolvedValue(undefined)
    const progress: number[] = []
    await runImportPlan(plan, (done) => progress.push(done))
    expect(db.insertBinderCards.mock.calls.map(([batch]) => batch.length)).toEqual([120, 120, 120, 10])
    const failed = db.insertBinderCards.mock.calls[1]![0].map((row: { id: string }) => row.id)
    expect(db.insertBinderCards.mock.calls[2]![0].map((row: { id: string }) => row.id)).toEqual(failed)
    expect(progress).toEqual([0, 120, 130])
    expect(plan.inserts).toHaveLength(0)
  })
})
