import { supabase } from '../platform/platform.ts'

/** Lecturas del escáner por día. Las mismas que aplica `scan-card`. */
export const PRO_DAILY_SCANS = 50
export const FREE_DAILY_SCANS = 10

/** Lo que devuelve `my_pro_access()`: la misma respuesta que usan los topes del servidor. */
export function isProRow(data: unknown): boolean {
  const current = (Array.isArray(data) ? data[0] : null) as { is_pro?: unknown } | null | undefined
  return current?.is_pro === true
}

export async function loadProAccess(): Promise<boolean> {
  const { data, error } = await supabase.rpc('my_pro_access')
  if (error) throw new Error('No pude cargar tu suscripción.')
  return isProRow(data)
}
