import { friendlyError } from '../../../../packages/shared/src/text/friendlyError.ts'
import { hasProEntitlement, mapOfferingPackages, type PurchasePackage } from '../../../../packages/shared/src/account/purchases.ts'
import { normalizePublicEnvValue } from './publicEnv.ts'

type PurchasesModule = {
  configure: (options: { apiKey: string }) => void
  logIn: (userId: string) => Promise<unknown>
  logOut: () => Promise<unknown>
  getOfferings: () => Promise<{ current?: { availablePackages?: { identifier?: string; product?: { identifier?: string; priceString?: string; title?: string } }[] } | null }>
  purchasePackage: (pack: unknown) => Promise<{ customerInfo?: unknown }>
  restorePurchases: () => Promise<unknown>
  getCustomerInfo: () => Promise<unknown>
}

export type PurchasesStatus = {
  available: boolean
  configured: boolean
  reason: string | null
}

let native: PurchasesModule | null | undefined
let configured = false
let currentUser: string | null = null

function platformOS(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('react-native') as { Platform?: { OS?: string } }).Platform?.OS ?? 'android'
  } catch {
    return 'android'
  }
}

function apiKey(): string {
  if (platformOS() === 'ios') return normalizePublicEnvValue(process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY)
  return normalizePublicEnvValue(process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY)
}

/** Carga el módulo nativo solo si existe. En pruebas y en Expo Go no debe tumbar la app. */
export function loadPurchasesModule(): PurchasesModule | null {
  if (native !== undefined) return native
  try {
    // El require va dentro del try: en Node y en Expo Go el binario nativo no está.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require('react-native-purchases') as { default?: PurchasesModule } & PurchasesModule
    native = loaded.default ?? loaded
    if (!native?.configure) native = null
  } catch {
    native = null
  }
  return native
}

export function purchasesStatus(): PurchasesStatus {
  const module = loadPurchasesModule()
  if (!module) return { available: false, configured: false, reason: 'Las compras de la tienda no están disponibles en este entorno.' }
  if (!apiKey()) return { available: true, configured: false, reason: 'Falta la llave pública de RevenueCat.' }
  return { available: true, configured, reason: null }
}

export function configurePurchases(): PurchasesStatus {
  const status = purchasesStatus()
  if (!status.available || status.reason) return status
  const module = loadPurchasesModule()
  const key = apiKey()
  if (!module || !key || configured) return purchasesStatus()
  try {
    module.configure({ apiKey: key })
    configured = true
  } catch {
    native = null
    configured = false
    return { available: false, configured: false, reason: 'Las compras de la tienda no están disponibles en este entorno.' }
  }
  return purchasesStatus()
}

/** Cierra la sesión de RevenueCat aunque `syncPurchasesUser` no haya llegado a identificar a nadie. */
export async function logOutPurchases(): Promise<void> {
  const status = configurePurchases()
  const module = loadPurchasesModule()
  if (!status.configured || !module) return
  try {
    await module.logOut()
  } catch {
    // Un fallo de la tienda no impide borrar la cuenta.
  }
  currentUser = null
}

export async function syncPurchasesUser(userId: string | null): Promise<void> {
  const status = configurePurchases()
  const module = loadPurchasesModule()
  if (!status.configured || !module) return
  try {
    if (!userId) {
      if (currentUser) await module.logOut()
      currentUser = null
      return
    }
    if (currentUser === userId) return
    await module.logIn(userId)
    currentUser = userId
  } catch {
    // Un fallo de la tienda no cierra la sesión de Supabase.
  }
}

export async function listProPackages(): Promise<PurchasePackage[]> {
  const status = configurePurchases()
  const module = loadPurchasesModule()
  if (!status.configured || !module) return []
  try {
    const offerings = await module.getOfferings()
    return mapOfferingPackages(offerings.current?.availablePackages)
  } catch {
    return []
  }
}

export async function purchasePro(pack?: PurchasePackage): Promise<{ ok: true; pro: boolean } | { ok: false; message: string }> {
  const status = configurePurchases()
  const module = loadPurchasesModule()
  if (!status.configured || !module) return { ok: false, message: status.reason ?? 'Las compras no están disponibles.' }
  try {
    const offerings = await module.getOfferings()
    const available = offerings.current?.availablePackages ?? []
    const chosen = pack ? available.find((item) => item.identifier === pack.identifier || item.product?.identifier === pack.productId) : available[0]
    if (!chosen) return { ok: false, message: 'Todavía no hay un plan PRO publicado en la tienda.' }
    const result = await module.purchasePackage(chosen)
    return { ok: true, pro: hasProEntitlement(result.customerInfo as never) }
  } catch (reason) {
    const cancelled = (reason as { userCancelled?: unknown } | null)?.userCancelled === true || /cancel/i.test(String((reason as Error | null)?.message ?? ''))
    if (cancelled) return { ok: false, message: 'Cancelaste la compra.' }
    return { ok: false, message: friendlyError(reason, 'No pude completar la compra.') }
  }
}

export async function restoreProPurchases(): Promise<{ ok: true; pro: boolean } | { ok: false; message: string }> {
  const status = configurePurchases()
  const module = loadPurchasesModule()
  if (!status.configured || !module) return { ok: false, message: status.reason ?? 'Las compras no están disponibles.' }
  try {
    const info = await module.restorePurchases()
    return { ok: true, pro: hasProEntitlement(info as never) }
  } catch (reason) {
    return { ok: false, message: friendlyError(reason, 'No pude restaurar las compras.') }
  }
}

export async function readStorePro(): Promise<boolean> {
  const status = configurePurchases()
  const module = loadPurchasesModule()
  if (!status.configured || !module) return false
  try {
    return hasProEntitlement((await module.getCustomerInfo()) as never)
  } catch {
    return false
  }
}

/** Solo para pruebas: olvida el módulo cacheado. */
export function resetPurchasesForTests(): void {
  native = undefined
  configured = false
  currentUser = null
}
