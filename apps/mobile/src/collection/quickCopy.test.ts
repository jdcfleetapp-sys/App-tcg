import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { besidesLabel, copiesBesides, planCopyAdd, stackForCard } from '../../../../packages/shared/src/collection/binderCopies.ts'
import type { BinderCardRow } from '../../../../packages/shared/src/types/binders.ts'

function row(patch: Partial<BinderCardRow>): BinderCardRow {
  return {
    id: 'r1',
    binder_id: 'b1',
    card_id: 'sv3-125',
    language: 'ES-LATAM',
    condition: 'NM',
    variant: 'normal',
    quantity: 1,
    price_paid_mxn: null,
    grading_company: null,
    grade: null,
    cert_number: null,
    graded_value_mxn: null,
    notes: null,
    ...patch,
  }
}

describe('+ rápido y - 1 + de Explorar', () => {
  it('cuenta aparte las copias que no cambia - 1 +, para no decir «Tienes 2» junto a un 1', () => {
    const loose = row({ id: 'loose' })
    const slab = row({ id: 'slab', grading_company: 'PSA', grade: '10' })
    const stack = stackForCard([loose, slab], 'sv3-125', 'normal')
    assert.equal(stack?.id, 'loose')
    assert.deepEqual(copiesBesides([loose, slab], 'sv3-125', stack), { total: 1, graded: 1 })
    assert.equal(besidesLabel({ total: 1, graded: 1 }), '+1 gradeada')
    const holo = row({ id: 'holo', variant: 'holo', quantity: 2 })
    assert.equal(besidesLabel(copiesBesides([loose, slab, holo], 'sv3-125', stack)), '+3 en otras versiones')
    assert.equal(besidesLabel(copiesBesides([loose], 'sv3-125', stack)), '')
  })

  it('nunca toma una gradeada como la pila de copias', () => {
    const slab = row({ id: 'slab', grading_company: 'PSA', grade: '10' })
    assert.equal(stackForCard([slab], 'sv3-125', 'normal'), null)
    assert.equal(stackForCard([slab], 'sv3-125'), null)
  })

  it('con una gradeada y una raw, cambia la raw', () => {
    const slab = row({ id: 'slab', grading_company: 'PSA', grade: '10', quantity: 1 })
    const raw = row({ id: 'raw', quantity: 3 })
    assert.equal(stackForCard([slab, raw], 'sv3-125', 'normal')?.id, 'raw')
  })

  it('prefiere la copia NM de la variante base', () => {
    const played = row({ id: 'lp', condition: 'LP' })
    const nm = row({ id: 'nm' })
    const holo = row({ id: 'holo', variant: 'reverse' })
    assert.equal(stackForCard([holo, played, nm], 'sv3-125', 'normal')?.id, 'nm')
  })

  it('sumar NM raw crece la fila raw, no el slab', () => {
    const slab = row({ id: 'slab', grading_company: 'PSA', grade: '10' })
    const raw = row({ id: 'raw', quantity: 2 })
    const plan = planCopyAdd([slab, raw], 'b1', { cardId: 'sv3-125', language: 'ES-LATAM', condition: 'NM', variant: 'normal' })
    assert.deepEqual(plan, { kind: 'quantity', rowId: 'raw', quantity: 3 })
  })

  it('si solo hay un slab, la copia raw es una fila nueva', () => {
    const slab = row({ id: 'slab', grading_company: 'PSA', grade: '10' })
    const plan = planCopyAdd([slab], 'b1', { cardId: 'sv3-125', language: 'ES-LATAM', condition: 'NM', variant: 'normal' })
    assert.equal(plan.kind, 'new')
    assert.equal(plan.kind === 'new' ? plan.gradingCompany : 'x', null)
  })
})
