import { GRADING_COMPANIES, isGradingCompany, gradesFor, type GradingCompany } from '../catalog/grading.ts'
import { invokeFunction } from '../lib/invokeFunction.ts'
import { supabase } from '../platform/platform.ts'

export type GradedPriceResult = {
  available: boolean
  reason?: string
  medianUsd: number | null
  sampleCount: number
  source?: string
  cached?: boolean
}

/** Grados con precio de una carta. `checked` es falso si nadie la ha consultado: no se sabe si tiene. */
export type GradedAvailability = {
  checked: boolean
  grades: Partial<Record<GradingCompany, string[]>>
}

export function gradedAvailability(
  rows: { grading_company: string; grade: string; median_usd: number | string | null }[],
): GradedAvailability {
  const grades: GradedAvailability['grades'] = {}
  for (const row of rows) {
    if (!isGradingCompany(row.grading_company) || !(Number(row.median_usd) > 0)) continue
    grades[row.grading_company] = [...(grades[row.grading_company] ?? []), row.grade]
  }
  for (const company of GRADING_COMPANIES) {
    const order = gradesFor(company)
    grades[company]?.sort((left, right) => order.indexOf(left) - order.indexOf(right))
  }
  return { checked: rows.length > 0, grades }
}

/** Lee lo ya consultado, sin sesión ni gastar el límite diario. Null si no se pudo leer. */
export async function loadGradedAvailability(cardId: string): Promise<GradedAvailability | null> {
  const { data, error } = await supabase
    .from('graded_prices_cache')
    .select('grading_company, grade, median_usd')
    .eq('card_id', cardId)
    .abortSignal(AbortSignal.timeout(9000))
  return error || !data ? null : gradedAvailability(data)
}

/** Requiere sesión. El servidor identifica la carta por su id. */
export async function loadGradedPrice(input: {
  cardId: string
  company: string
  grade: string
}): Promise<GradedPriceResult> {
  const { data, error } = await invokeFunction<GradedPriceResult>('graded-prices', input)
  if (error || !data) {
    const status = (error as { context?: { status?: number } } | null)?.context?.status
    return { available: false, reason: status === 429 ? 'daily_limit' : 'upstream', medianUsd: null, sampleCount: 0 }
  }
  const median = typeof data.medianUsd === 'number' && Number.isFinite(data.medianUsd) ? data.medianUsd : null
  return {
    available: data.available === true,
    reason: typeof data.reason === 'string' ? data.reason : undefined,
    medianUsd: median != null && median > 0 ? median : null,
    sampleCount: Math.max(0, Math.trunc(typeof data.sampleCount === 'number' ? data.sampleCount : 0)),
    source: data.source,
    cached: data.cached,
  }
}
