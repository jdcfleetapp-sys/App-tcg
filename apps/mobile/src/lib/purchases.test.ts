import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hasProEntitlement, mapOfferingPackages, PRO_ENTITLEMENT } from '../../../../packages/shared/src/account/purchases.ts'
import { loadPurchasesModule, purchasesStatus, resetPurchasesForTests } from './purchases.ts'

describe('RevenueCat sin módulo nativo', () => {
  it('no truena en pruebas y reporta que no está disponible', () => {
    resetPurchasesForTests()
    assert.equal(loadPurchasesModule(), null)
    const status = purchasesStatus()
    assert.equal(status.available, false)
    assert.equal(status.configured, false)
  })

  it('mapea el entitlement kardexia_pro y los paquetes con precio', () => {
    assert.equal(PRO_ENTITLEMENT, 'kardexia_pro')
    assert.equal(hasProEntitlement({ entitlements: { active: { kardexia_pro: { identifier: 'kardexia_pro' } } } }), true)
    assert.equal(hasProEntitlement({ entitlements: { active: {} } }), false)
    assert.deepEqual(
      mapOfferingPackages([{ identifier: '$rc_monthly', product: { identifier: 'kardexia_pro_monthly', priceString: '$79.00', title: 'Kardexia PRO' } }]),
      [{ identifier: '$rc_monthly', productId: 'kardexia_pro_monthly', priceString: '$79.00', title: 'Kardexia PRO' }],
    )
  })
})
