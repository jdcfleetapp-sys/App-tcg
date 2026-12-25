import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { friendlyAuthError, newPasswordError } from './authErrors'
import { RECOVERY_PATH, recoveryLink } from './recoveryLink'

const DEFAULT = 'No pude completar la operación. Intenta otra vez en unos minutos.'

describe('friendlyAuthError', () => {
  it('traduce acceso y registro', () => {
    assert.equal(friendlyAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' }), 'Correo o contraseña incorrectos.')
    assert.equal(friendlyAuthError({ message: 'Invalid login credentials' }), 'Correo o contraseña incorrectos.')
    assert.equal(friendlyAuthError({ message: 'User already registered' }), 'Ese correo ya tiene cuenta. Inicia sesión.')
    assert.match(friendlyAuthError({ code: 'email_not_confirmed', message: 'Email not confirmed' }), /confirmar tu correo/)
    assert.equal(
      friendlyAuthError({ code: 'validation_failed', message: 'Unable to validate email address: invalid format' }),
      'Escribe un correo válido.',
    )
  })

  it('distingue contraseña corta, filtrada, poco variada y repetida', () => {
    const weak = (message: string, reasons: string[]) => friendlyAuthError({ code: 'weak_password', message, reasons })
    assert.equal(weak('Password should be at least 8 characters.', ['length']), 'La contraseña debe tener al menos 8 caracteres.')
    assert.match(weak('Password is known to be weak and easy to guess, please choose a different one.', ['pwned']), /filtración/)
    assert.match(weak('Password should contain at least one character of each: abc, ABC, 0123.', ['characters']), /mayúsculas/)
    assert.match(friendlyAuthError({ message: 'Password is known to be weak and easy to guess' }), /filtración/)
    assert.match(friendlyAuthError({ code: 'same_password', message: 'New password should be different from the old password.' }), /distinta/)
  })

  it('traduce la recuperación: enlace vencido, otro navegador y límites', () => {
    assert.match(friendlyAuthError({ code: 'otp_expired', message: 'Email link is invalid or has expired' }), /Pide otro/)
    assert.match(friendlyAuthError({ message: 'Email link is invalid or has expired' }), /Pide otro/)
    assert.match(friendlyAuthError({ message: 'both auth code and code verifier should be non-empty' }), /mismo navegador/)
    assert.match(friendlyAuthError({ message: 'Auth session missing!' }), /sesión/)
    assert.match(friendlyAuthError({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' }), /varios correos/)
    assert.equal(
      friendlyAuthError({ code: 'over_email_send_rate_limit', message: 'For security purposes, you can only request this after 37 seconds.' }),
      'Espera 37 segundos antes de intentarlo otra vez.',
    )
  })

  it('avisa de la falta de conexión y del proveedor apagado', () => {
    assert.match(friendlyAuthError(new TypeError('Failed to fetch')), /conexión/)
    assert.match(friendlyAuthError({ code: 'validation_failed', message: 'Unsupported provider: provider is not enabled' }, 'Apple'), /^Apple todavía no/)
  })

  it('nunca devuelve el texto original', () => {
    for (const error of ['Database error saving new user', { code: 'nuevo_codigo', message: 'Something new' }, { code: 'constructor' }, null, undefined, 42]) {
      assert.equal(friendlyAuthError(error), DEFAULT)
    }
  })

  it('ningún código que conoce el cliente de Supabase sale en inglés', () => {
    const source = readFileSync(new URL('../../node_modules/@supabase/auth-js/dist/module/lib/error-codes.d.ts', import.meta.url), 'utf8')
    const codes = [...source.matchAll(/'([a-z0-9_]+)'/g)].map((match) => match[1]!)
    assert.ok(codes.length > 50)
    for (const code of codes) {
      const shown = friendlyAuthError({ code, message: `raw english ${code}` })
      assert.doesNotMatch(shown, /raw english|_/, code)
      assert.match(shown, /\.$/, code)
    }
  })
})

describe('contraseña nueva', () => {
  it('pide el mínimo y que coincidan', () => {
    assert.equal(newPasswordError('12345', '12345'), 'La contraseña debe tener al menos 6 caracteres.')
    assert.equal(newPasswordError('123456', '123457'), 'Las contraseñas no coinciden.')
    assert.equal(newPasswordError('123456', '123456'), null)
  })
})

describe('recoveryLink', () => {
  const at = (pathname: string, search = '', hash = '') => recoveryLink({ pathname, search, hash })

  it('reconoce el código, el token y el error que manda Supabase', () => {
    assert.deepEqual(at(RECOVERY_PATH, '?code=abc'), { onPath: true, hasCode: true, hasError: false, tokenHash: null })
    assert.equal(at(`${RECOVERY_PATH}/`, '?token_hash=xyz&type=recovery').tokenHash, 'xyz')
    assert.equal(at(RECOVERY_PATH, '', '#error=access_denied&error_code=otp_expired&sb=').hasError, true)
  })

  it('no confunde otra página ni otro tipo de enlace', () => {
    assert.equal(at('/', '?token_hash=xyz&type=recovery').tokenHash, null)
    assert.equal(at(RECOVERY_PATH, '?token_hash=xyz&type=signup').tokenHash, null)
    assert.equal(at('/explorar').onPath, false)
  })
})
