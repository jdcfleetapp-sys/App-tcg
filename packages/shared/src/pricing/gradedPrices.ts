import { invokeFunction } from '../lib/invokeFunction.ts'

export type GradedPriceResult = {
  available: boolean
  reason?: string
  medianUsd: number | null
  sampleCount: number
  source?: string
  cached?: boolean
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
