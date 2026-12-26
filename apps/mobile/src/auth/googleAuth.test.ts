import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseOAuthCallback } from './googleCallback.ts'

describe('retorno de Google', () => {
  it('lee el código PKCE de la query', () => {
    assert.equal(parseOAuthCallback('kardexia://auth-callback?code=abc').code, 'abc')
    assert.equal(parseOAuthCallback('exp://127.0.0.1:8081/--/auth-callback?code=xyz').code, 'xyz')
  })

  it('lee los tokens del fragmento', () => {
    const parsed = parseOAuthCallback('kardexia://auth-callback#access_token=tok&refresh_token=ref')
    assert.equal(parsed.accessToken, 'tok')
    assert.equal(parsed.refreshToken, 'ref')
  })

  it('lee el error de OAuth', () => {
    assert.equal(parseOAuthCallback('kardexia://auth-callback?error=access_denied').error, 'access_denied')
  })
})
