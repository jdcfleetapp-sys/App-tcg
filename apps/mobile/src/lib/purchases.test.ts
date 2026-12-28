import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hasProEntitlement, mapOfferingPackages, PRO_ENTITLEMENT } from '../../../../packages/shared/src/account/purchases.ts'
import { loadPurchasesModule, purchaseFailure, purchasePro, purchasesStatus, resetPurchasesForTests } from './purchases.ts'

describe('RevenueCat sin módulo nativo', () => {
  it('no truena en pruebas y reporta que no está disponible', () => {
    resetPurchasesForTests()
    assert.equal(loadPurchasesModule(), null)
    const status = purchasesStatus()
    assert.equal(status.available, false)
    assert.equal(status.configured, false)
  })

  it('sin oferta publicada avisa con calma y sin notas técnicas', async () => {
    resetPurchasesForTests()
    const missing = await purchasePro()
    for (const failure of [missing, purchaseFailure({ code: '23', message: 'There is an issue with your configuration.' }), purchaseFailure({ code: '5', message: 'The product is not available for purchase.' })]) {
      assert.equal(failure.ok, false)
      if (failure.ok) continue
      assert.equal(failure.tone, 'info')
      assert.match(failure.message, /todavía no está disponible en la tienda/)
    }
  })

  it('distingue cancelar, quedarse sin red y un fallo de la tienda', () => {
    assert.equal(purchaseFailure({ code: '1', userCancelled: true }).message, 'Cancelaste la compra.')
    assert.match(purchaseFailure({ code: '10', message: 'Error performing request.' }).message, /Sin conexión con la tienda/)
    assert.equal(purchaseFailure({ code: '2', message: 'There was a problem with the store.' }).tone, 'error')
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
