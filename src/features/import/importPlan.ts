import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { currencyToMxn, type FxRates } from '../../lib/currency'
import type { GradingCompany } from '../../lib/grading'
import { BINDER_CARD_BATCH, insertBinderCards, type BinderCardRow, type NewBinderCard } from '../../services/binders'
import { patchBinderCard } from '../binders/binderEdits'
import { mergePaid } from '../binders/paidPrice'
import { eachLimited } from '../scanner/pageBox'
import type { ImportRow, PaidCurrency } from './importRows'

export type DuplicateMode = 'sum' | 'skip'

export type ImportCopy = {
  cardId: string
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  gradingCompany: GradingCompany | null
  grade: string | null
  certNumber: string | null
  pricePaidMxn: number | null
}

export type ImportPlan = {
  inserts: NewBinderCard[]
  updates: { id: string; quantity: number; pricePaidMxn: number | null }[]
  /** Copias que no se guardan porque la carpeta ya las tiene. */
  skipped: number
}

/** Costo por copia en pesos. Lo que ya viene en MXN se conserva tal cual. */
export function paidInMxn(paid: ImportRow['paid'], fallback: PaidCurrency, fx: FxRates): number | null {
  if (!paid) return null
  const currency = paid.currency ?? fallback
  if (currency === 'EUR') return Math.round(paid.amount * fx.eurToMxn * 100) / 100
  return currencyToMxn(paid.amount, currency, fx)
}

type CopyKey = Pick<ImportCopy, 'cardId' | 'language' | 'condition' | 'variant' | 'gradingCompany' | 'grade' | 'certNumber'>

function keyOf(copy: CopyKey): string {
  // Dos slabs con certificado distinto son dos piezas, no dos copias.
  return [copy.cardId, copy.language, copy.condition, copy.variant, copy.gradingCompany, copy.grade, copy.certNumber].join('|')
}

/**
 * Qué se inserta y qué se suma. `variantOf` traduce la variante guardada a la real: `normal` es también el
 * valor de los registros viejos en cartas que no tienen Normal.
 */
export function buildImportPlan(
  copies: ImportCopy[],
  existing: BinderCardRow[],
  binderId: string,
  mode: DuplicateMode,
  variantOf: (cardId: string, variant: string) => string = (_cardId, variant) => variant,
  newId: () => string = () => crypto.randomUUID(),
): ImportPlan {
  const grouped = new Map<string, ImportCopy>()
  for (const raw of copies) {
    const copy = { ...raw, variant: variantOf(raw.cardId, raw.variant) }
    const key = keyOf(copy)
    const current = grouped.get(key)
    if (!current) {
      grouped.set(key, copy)
      continue
    }
    grouped.set(key, {
      ...current,
      quantity: current.quantity + copy.quantity,
      pricePaidMxn: mergePaid({ quantity: current.quantity, paid: current.pricePaidMxn }, { quantity: copy.quantity, paid: copy.pricePaidMxn }),
    })
  }

  const saved = new Map<string, BinderCardRow>()
  for (const row of existing) {
    const key = keyOf({
      cardId: row.card_id,
      language: row.language ?? 'ES-LATAM',
      condition: row.condition ?? 'NM',
      variant: variantOf(row.card_id, row.variant),
      gradingCompany: row.grading_company,
      grade: row.grade,
      certNumber: row.cert_number,
    })
    if (!saved.has(key)) saved.set(key, row)
  }

  const plan: ImportPlan = { inserts: [], updates: [], skipped: 0 }
  for (const [key, copy] of grouped) {
    const row = saved.get(key)
    if (!row) plan.inserts.push({ id: newId(), binderId, ...copy })
    else if (mode === 'skip') plan.skipped += copy.quantity
    else {
      plan.updates.push({
        id: row.id,
        quantity: row.quantity + copy.quantity,
        pricePaidMxn: mergePaid({ quantity: row.quantity, paid: row.price_paid_mxn }, { quantity: copy.quantity, paid: copy.pricePaidMxn }),
      })
    }
  }
  return plan
}

/**
 * Guarda el plan por lotes y va quitando de él lo que ya quedó, así reintentar no duplica nada: las filas
 * nuevas llevan su id y las sumas escriben la cantidad final.
 */
export async function runImportPlan(plan: ImportPlan, onProgress: (done: number, total: number) => void): Promise<void> {
  const total = plan.inserts.length + plan.updates.length
  let done = 0
  onProgress(done, total)
  while (plan.inserts.length > 0) {
    const batch = plan.inserts.slice(0, BINDER_CARD_BATCH)
    await insertBinderCards(batch)
    plan.inserts.splice(0, batch.length)
    done += batch.length
    onProgress(done, total)
  }
  await eachLimited([...plan.updates], 4, async (update) => {
    await patchBinderCard(update.id, { quantity: update.quantity, price_paid_mxn: update.pricePaidMxn })
    plan.updates = plan.updates.filter((item) => item !== update)
    done += 1
    onProgress(done, total)
  })
}
