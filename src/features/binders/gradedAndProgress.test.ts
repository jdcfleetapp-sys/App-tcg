import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import type { BinderCardRow } from '../../services/binders'
import { gradedNotice, lineFrom, progressLabel, sumBinderLines } from './binderPricing'

const fx = { usdToMxn: 20, eurToMxn: 22, source: 'fallback' } as Parameters<typeof lineFrom>[4]
const row = (patch: Partial<BinderCardRow>): BinderCardRow => ({
  id: 'fila', binder_id: 'a', card_id: 'sm3-20', language: 'EN', condition: 'NM', variant: 'normal', quantity: 1, price_paid_mxn: null,
  grading_company: 'PSA', grade: '10', cert_number: null, graded_value_mxn: null, ...patch,
})
const line = (patch: Partial<BinderCardRow>, usd: number | null = 10) =>
  lineFrom(row(patch), undefined, undefined, usd == null ? [] : [{ id: 'normal', tcgUsd: usd, cmEur: null }], fx)

describe('copias y cartas', () => {
  it('usa singular y plural', () => {
    expect(progressLabel(233, 146)).toBe('233 copias · 146 cartas')
    expect(progressLabel(1, 1)).toBe('1 copia · 1 carta')
    expect(progressLabel(3, 1)).toBe('3 copias · 1 carta')
    expect(progressLabel(0, 0)).toBe('0 copias · 0 cartas')
  })
})

describe('gradeada sin valor anotado', () => {
  it('avisa que se valúa como raw', () => {
    const graded = line({})
    expect(graded).toMatchObject({ intercambio: 200, gradedAsRaw: true })
    expect(gradedNotice(graded, true)).toBe('Sin precio de gradeada — valuada como raw')
    // En una carpeta ajena el dueño pudo anotar un valor que no se comparte.
    expect(gradedNotice(graded, false)).toBe('Valuada como raw')
  })

  it('sin precio raw tampoco dice que la valuó', () => {
    expect(gradedNotice(line({}, null), true)).toBe('Sin precio de gradeada')
  })

  it('con valor anotado usa ese y no avisa; cero no es un valor', () => {
    const graded = line({ graded_value_mxn: 5000 })
    expect(sumBinderLines([graded]).intercambio).toBe(5000)
    expect(gradedNotice(graded, true)).toBeNull()
    expect(line({ graded_value_mxn: 0 })).toMatchObject({ intercambio: 200, gradedAsRaw: true })
  })

  it('una carta sin gradear nunca avisa', () => {
    expect(gradedNotice(line({ grading_company: null, grade: null }), true)).toBeNull()
  })
})
