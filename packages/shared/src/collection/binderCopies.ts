import type { GradingCompany } from '../catalog/grading.ts'
import type { CardCondition, CardLanguage } from '../pricing/priceEngine.ts'
import type { BinderCardRow } from '../types/binders.ts'
import { cleanNote } from './binderNotes.ts'
import { mergePaid, parsePaid } from './paidPrice.ts'
import { findSameCopy } from './sameCopy.ts'

/**
 * Copias sin gradear que cuenta y cambia el control rápido. Una gradeada vale distinto y es única: solo se toca
 * desde la carpeta. Se prefiere la variante base si se conoce; `normal` es el valor de los registros viejos.
 */
export function stackForCard(cards: BinderCardRow[], cardId: string, baseVariant?: string | null): BinderCardRow | null {
  const raw = cards.filter((card) => card.card_id === cardId && !card.grading_company && !card.grade)
  if (baseVariant) {
    const rows = raw.filter((card) => card.variant === baseVariant || card.variant === 'normal')
    return rows.find((card) => card.condition === 'NM') ?? rows[0] ?? null
  }
  return (
    raw.find((card) => card.variant === 'normal' && card.language === 'ES-LATAM' && card.condition === 'NM') ??
    raw[0] ??
    null
  )
}

export type CopyInput = {
  cardId: string
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity?: number
  pricePaidMxn?: number | null
  gradingCompany?: GradingCompany | null
  grade?: string | null
}

/**
 * Copias de la carta en la carpeta que no están en `stack`, la pila que cambia `- 1 +`: gradeadas, otra variante,
 * otro idioma u otro estado. `graded` cuenta solo los slabs.
 */
export function copiesBesides(cards: BinderCardRow[], cardId: string, stack: BinderCardRow | null): { total: number; graded: number } {
  let total = 0
  let graded = 0
  for (const card of cards) {
    if (card.card_id !== cardId || card.id === stack?.id) continue
    total += card.quantity
    if (card.grading_company || card.grade) graded += card.quantity
  }
  return { total, graded }
}

/** Micro-aviso junto a `- 1 +`: `+1 gradeada`, `+2 en otras versiones`; vacío si no hay más copias. */
export function besidesLabel({ total, graded }: { total: number; graded: number }): string {
  if (total < 1) return ''
  if (graded === total) return `+${total} ${total === 1 ? 'gradeada' : 'gradeadas'}`
  return `+${total} ${total === 1 ? 'en otra versión' : 'en otras versiones'}`
}

/** Qué hacer al sumar una copia: crecer la fila igual (y promediar el costo) o crear otra. */
export type CopyPlan =
  | { kind: 'quantity'; rowId: string; quantity: number }
  | { kind: 'merge'; rowId: string; quantity: number; pricePaidMxn: number | null }
  | { kind: 'new'; variant: string; gradingCompany: GradingCompany | null; grade: string | null }

export function planCopyAdd(cards: BinderCardRow[], binderId: string, input: CopyInput): CopyPlan {
  const variant = input.variant.trim() || 'normal'
  const gradingCompany = input.gradingCompany ?? null
  const grade = gradingCompany ? input.grade?.trim() || null : null
  const existing = findSameCopy(cards, binderId, { ...input, variant, gradingCompany, grade })
  if (!existing) return { kind: 'new', variant, gradingCompany, grade }
  const added = input.quantity ?? 1
  const quantity = existing.quantity + added
  if (input.pricePaidMxn == null) return { kind: 'quantity', rowId: existing.id, quantity }
  const pricePaidMxn = mergePaid({ quantity: existing.quantity, paid: existing.price_paid_mxn }, { quantity: added, paid: input.pricePaidMxn })
  return { kind: 'merge', rowId: existing.id, quantity, pricePaidMxn }
}

export type BinderCardDraft = {
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  pricePaidMxn: number | null
  gradingCompany: GradingCompany | null
  grade: string | null
  certNumber: string | null
  gradedValueMxn: number | null
  notes: string
}

/** Columnas de `binder_cards` que cambia «Editar carta». */
export function draftFields(patch: BinderCardDraft) {
  return {
    language: patch.language,
    condition: patch.condition,
    variant: patch.variant.trim() || 'normal',
    quantity: patch.quantity,
    price_paid_mxn: patch.pricePaidMxn,
    grading_company: patch.gradingCompany,
    grade: patch.gradingCompany ? patch.grade : null,
    cert_number: patch.certNumber,
    graded_value_mxn: patch.gradedValueMxn,
    notes: cleanNote(patch.notes),
  }
}

/** Lo escrito en «Editar carta», tal cual lo teclea la persona. */
export type CardEditorForm = {
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: string
  paid: string
  gradingCompany: GradingCompany | null
  grade: string
  certNumber: string
  gradedValue: string
  notes: string
}

/** Valida el formulario: devuelve el cambio listo para guardar o el mensaje que se muestra. */
export function readCardDraft(form: CardEditorForm): { draft: BinderCardDraft } | { error: string } {
  const count = Number(form.quantity)
  if (!Number.isInteger(count) || count < 1) return { error: 'La cantidad tiene que ser un entero mayor que cero.' }
  const pricePaidMxn = parsePaid(form.paid)
  if (pricePaidMxn === 'invalid') return { error: 'Escribe un monto válido en Cuánto pagaste.' }
  if (form.gradingCompany && !form.grade.trim()) return { error: 'Elige el grado del slab.' }
  const gradedTrim = form.gradedValue.trim().replace(',', '.')
  let gradedValueMxn: number | null = null
  if (form.gradingCompany && gradedTrim) {
    const numeric = Number(gradedTrim)
    if (!Number.isFinite(numeric) || numeric < 0) return { error: 'El valor estimado no es válido.' }
    gradedValueMxn = numeric
  }
  return {
    draft: {
      language: form.language,
      condition: form.condition,
      variant: form.variant,
      quantity: count,
      pricePaidMxn,
      gradingCompany: form.gradingCompany,
      grade: form.gradingCompany ? form.grade.trim() : null,
      certNumber: form.gradingCompany ? form.certNumber.trim() || null : null,
      gradedValueMxn,
      notes: form.notes,
    },
  }
}
