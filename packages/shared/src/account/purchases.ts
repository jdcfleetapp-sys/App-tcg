/** Contrato con RevenueCat: el entitlement real del proyecto. */
export const PRO_ENTITLEMENT = 'kardexia_pro'
export const PRO_SKU = 'kardexia_pro_monthly'

export type CustomerEntitlements = {
  entitlements?: { active?: Record<string, unknown> | null } | null
}

/** True si el cliente de RevenueCat tiene el entitlement PRO activo. */
export function hasProEntitlement(info: CustomerEntitlements | null | undefined): boolean {
  const active = info?.entitlements?.active
  return Boolean(active && typeof active === 'object' && PRO_ENTITLEMENT in active)
}

export type PurchasePackage = {
  identifier: string
  productId: string
  priceString: string
  title: string
}

export function mapOfferingPackages(
  packages: { identifier?: string; product?: { identifier?: string; priceString?: string; title?: string } }[] | null | undefined,
): PurchasePackage[] {
  return (packages ?? []).flatMap((item) => {
    const productId = item.product?.identifier?.trim()
    const priceString = item.product?.priceString?.trim()
    if (!productId || !priceString) return []
    return [{ identifier: item.identifier ?? productId, productId, priceString, title: item.product?.title?.trim() || 'Kardexia PRO' }]
  })
}
