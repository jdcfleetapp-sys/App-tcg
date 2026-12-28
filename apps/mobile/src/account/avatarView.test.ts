import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { avatarView } from './avatarView.ts'

const ana = { id: 'ana', email: 'ana@correo.com' }
const anaAccount = { userId: 'ana', profile: { displayName: 'Ana', avatarUrl: null } }

describe('avatar del encabezado', () => {
  it('al cerrar sesión no conserva la inicial ni la foto, aunque el perfil siga en memoria', () => {
    assert.deepEqual(avatarView(ana, anaAccount), { kind: 'initial', text: 'A' })
    assert.deepEqual(avatarView(null, anaAccount), { kind: 'icon' })
    assert.deepEqual(avatarView(null, { userId: 'ana', profile: { displayName: 'Ana', avatarUrl: 'https://x/a.jpg' } }), { kind: 'icon' })
    assert.deepEqual(avatarView(null, { userId: null, profile: null }), { kind: 'icon' })
  })

  it('al entrar con otra cuenta no muestra el perfil de la anterior', () => {
    assert.deepEqual(avatarView({ id: 'beto', email: 'beto@correo.com' }, anaAccount), { kind: 'initial', text: 'B' })
  })

  it('usa la foto, luego el nombre y luego el correo; sin nada, el ícono', () => {
    assert.deepEqual(avatarView(ana, { userId: 'ana', profile: { displayName: 'Zoe', avatarUrl: 'https://x/a.jpg' } }), { kind: 'photo', uri: 'https://x/a.jpg' })
    assert.deepEqual(avatarView(ana, { userId: 'ana', profile: { displayName: 'Zoe' } }), { kind: 'initial', text: 'Z' })
    assert.deepEqual(avatarView(ana, { userId: null, profile: null }), { kind: 'initial', text: 'A' })
    assert.deepEqual(avatarView({ id: 'x', email: null }, { userId: null, profile: null }), { kind: 'icon' })
  })
})
