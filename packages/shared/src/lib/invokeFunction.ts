import { FETCH_TIMEOUT_MS, retryableStatus, wait } from './fetchWithTimeout.ts'
import { supabase } from '../platform/platform.ts'

export async function invokeFunction<T>(
  name: string,
  body: Record<string, unknown>,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<{ data: T | null; error: Error | null }> {
  let lastError: Error | null = null

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const { data, error } = await supabase.functions.invoke(name, {
        body,
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!error) return { data: (data ?? null) as T | null, error: null }
      lastError = error instanceof Error ? error : new Error(String(error))
      const status = typeof error === 'object' && error && 'context' in error
        ? Number((error as { context?: { status?: number } }).context?.status)
        : NaN
      if (attempt === 0 && (!Number.isFinite(status) || retryableStatus(status))) {
        await wait(250)
        continue
      }
      return { data: null, error: lastError }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('La función no respondió.')
      if (attempt === 0) {
        await wait(250)
        continue
      }
    }
  }

  return { data: null, error: lastError }
}
