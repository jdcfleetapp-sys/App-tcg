import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  accessFormError,
  accessFormFilled,
  accessModeFrom,
  ACCESS_TABS,
  signUpOutcome,
  switchAccessLabel,
  switchAccessMode,
} from '../../../../packages/shared/src/auth/accessMode.ts'

describe('modo de la pantalla de acceso', () => {
  it('el botón Crear cuenta de Perfil abre directo en registro', () => {
    assert.equal(accessModeFrom('signup'), 'signup')
    assert.equal(accessModeFrom(['signup']), 'signup')
  })

  it('sin parámetro o con uno desconocido abre en Iniciar sesión', () => {
    assert.equal(accessModeFrom(undefined), 'signin')
    assert.equal(accessModeFrom('admin'), 'signin')
  })

  it('el enlace de abajo cambia Iniciar sesión ↔ Crear cuenta en los dos sentidos', () => {
    assert.equal(switchAccessMode('signin'), 'signup')
    assert.equal(switchAccessMode('signup'), 'signin')
    assert.equal(switchAccessMode(switchAccessMode('signin')), 'signin')
    assert.equal(switchAccessMode('recover'), 'signin')
    assert.equal(switchAccessLabel('signin'), '¿No tienes cuenta? Crear cuenta')
    assert.equal(switchAccessLabel('signup'), '¿Ya tienes cuenta? Iniciar sesión')
  })

  it('el selector ofrece los dos modos en orden', () => {
    assert.deepEqual(ACCESS_TABS.map((tab) => tab.label), ['Iniciar sesión', 'Crear cuenta'])
  })
})

describe('validación del formulario de acceso', () => {
  it('explica en español qué falta', () => {
    assert.equal(accessFormError('signin', '  ', 'x'), 'Escribe tu correo.')
    assert.match(accessFormError('signin', 'ana@correo', 'x') ?? '', /correo válido/)
    assert.equal(accessFormError('signin', 'ana@correo.com', ''), 'Escribe tu contraseña.')
    assert.match(accessFormError('signup', 'ana@correo.com', '12345') ?? '', /al menos 6 caracteres/)
  })

  it('deja pasar lo que está completo', () => {
    assert.equal(accessFormError('signup', ' ana@correo.com ', '123456'), null)
    // Una contraseña corta puede ser de una cuenta antigua: al iniciar sesión decide el servidor.
    assert.equal(accessFormError('signin', 'ana@correo.com', '123'), null)
    assert.equal(accessFormError('recover', 'ana@correo.com', ''), null)
  })
})

describe('resultado de crear la cuenta', () => {
  it('distingue entrar, confirmar el correo y correo ya registrado', () => {
    assert.equal(signUpOutcome({ session: {}, user: { identities: [{}] } }), 'signed-in')
    assert.equal(signUpOutcome({ session: null, user: { identities: [{}] } }), 'confirm-email')
    assert.equal(signUpOutcome({ session: null, user: { identities: [] } }), 'already-registered')
  })
})

describe('botón de enviar', () => {
  it('queda apagado mientras falte el correo o la contraseña', () => {
    assert.equal(accessFormFilled('signin', '', 'secreta1'), false)
    assert.equal(accessFormFilled('signin', '   ', 'secreta1'), false)
    assert.equal(accessFormFilled('signin', 'tu@correo.com', ''), false)
    assert.equal(accessFormFilled('signin', 'tu@correo.com', 'secreta1'), true)
    assert.equal(accessFormFilled('recover', 'tu@correo.com', ''), true)
  })
})
