import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clearLocalAccount, deleteConfirmReady } from './deleteAccountLogic.ts'

describe('Eliminar cuenta', () => {
  it('habilita el botón solo al escribir ELIMINAR, sin importar mayúsculas', () => {
    assert.equal(deleteConfirmReady('ELIMINAR'), true)
    assert.equal(deleteConfirmReady('eliminar'), true)
    assert.equal(deleteConfirmReady('  Eliminar  '), true)
    assert.equal(deleteConfirmReady('borrar'), false)
    assert.equal(deleteConfirmReady(''), false)
  })

  it('limpia AsyncStorage, SecureStore, memoria y RevenueCat', async () => {
    const removed: string[] = []
    let memory = false
    let secure = false
    let purchases = false
    await clearLocalAccount({
      asyncKeys: async () => ['kx:app-tcg.preferences', 'sb-demo-auth-token', 'other'],
      removeAsyncKeys: async (keys) => {
        removed.push(...keys)
      },
      removeSecureSession: async () => {
        secure = true
      },
      clearMemory: () => {
        memory = true
      },
      logOutPurchases: async () => {
        purchases = true
      },
    })
    assert.deepEqual(removed, ['kx:app-tcg.preferences', 'sb-demo-auth-token'])
    assert.equal(memory, true)
    assert.equal(secure, true)
    assert.equal(purchases, true)
  })
})
