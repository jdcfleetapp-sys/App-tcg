import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseOAuthCallback } from './googleCallback.ts'
import { googleRedirectTo, isAuthCallbackUrl, isExpoGoRuntime } from './googleRedirect.ts'

describe('redirect de Google', () => {
  it('en Expo Go no fuerza el esquema kardexia://', () => {
    assert.equal(isExpoGoRuntime('storeClient', 'expo'), true)
    const redirectTo = googleRedirectTo({ expoGo: true, expoGoUrl: 'exp://192.168.1.20:8081/--/auth-callback' })
    assert.equal(redirectTo, 'exp://192.168.1.20:8081/--/auth-callback')
    assert.equal(redirectTo.startsWith('kardexia://'), false)
  })

  it('en Dev Build o APK usa kardexia://auth-callback', () => {
    assert.equal(isExpoGoRuntime('standalone', null), false)
    assert.equal(isExpoGoRuntime('bare', null), false)
    assert.equal(googleRedirectTo({ expoGo: false, expoGoUrl: 'exp://192.168.1.20:8081/--/auth-callback' }), 'kardexia://auth-callback')
  })

  it('reconoce el retorno de auth-callback', () => {
    assert.equal(isAuthCallbackUrl('exp://192.168.1.20:8081/--/auth-callback?code=abc'), true)
    assert.equal(isAuthCallbackUrl('kardexia://auth-callback?code=abc'), true)
    assert.equal(isAuthCallbackUrl('kardexia://otra'), false)
  })
})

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
