import { serviceHeaders, type Service } from './guard.ts'

export type ProProvider = 'stripe' | 'apple' | 'google' | 'manual'
export type ProAccess = { isPro: boolean; provider: ProProvider | null }

export const STORE_PRO_MESSAGE =
  'Ya tienes Kardexia PRO activo desde tu tienda móvil. Adminístralo desde App Store o Google Play para evitar un cobro doble.'

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

/** Lee `pro_access()`. Lanza si no se puede comprobar: antes de cobrar no se adivina. */
export async function proAccess(service: Service, userId: string, fetcher: Fetcher = fetch): Promise<ProAccess> {
  const response = await fetcher(`${service.url}/rest/v1/rpc/pro_access`, {
    method: 'POST',
    headers: serviceHeaders(service),
    body: JSON.stringify({ p_user: userId }),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`pro_access ${response.status}`)
  }
  const rows: unknown = await response.json()
  const row = (Array.isArray(rows) ? rows[0] : null) as { is_pro?: unknown; provider?: unknown } | null | undefined
  if (typeof row?.is_pro !== 'boolean') throw new Error('pro_access sin datos')
  return { isPro: row.is_pro, provider: (row.provider as ProProvider | null) ?? null }
}

export function paidInStore(access: ProAccess): boolean {
  return access.isPro && (access.provider === 'apple' || access.provider === 'google')
}
