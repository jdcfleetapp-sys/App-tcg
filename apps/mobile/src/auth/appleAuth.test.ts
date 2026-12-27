import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { appleDisplayName, appleFullName, isAppleCancel } from './appleAuthLogic.ts'

describe('Sign in with Apple', () => {
  it('reconoce la cancelación del diálogo sin tratarla como error', () => {
    assert.equal(isAppleCancel({ code: 'ERR_REQUEST_CANCELED' }), true)
    assert.equal(isAppleCancel(new Error('The user canceled the authorization attempt')), true)
    assert.equal(isAppleCancel(new Error('network')), false)
  })

  it('arma el nombre completo solo en el primer inicio', () => {
    assert.equal(appleFullName({ givenName: 'José', familyName: 'Núñez' }), 'José Núñez')
    assert.equal(appleFullName(null), '')
    assert.equal(appleDisplayName('José Núñez'), 'José Núñez')
    assert.equal(appleDisplayName('J'), null)
  })
})
