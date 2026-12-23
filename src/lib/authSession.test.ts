import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { returnPath } from './authReturn'
import { trustedAvatarUrl } from './trustedAvatar'

describe('returnPath', () => {
  const now = 1_000_000_000
  const saved = (path: string, ago = 0) => JSON.stringify({ path, at: now - ago })
  const back = { pathname: '/', search: '?code=abc' }

  it('vuelve a la pantalla de la que se salió, también si se canceló en Google', () => {
    for (const path of ['/mercado', '/carpetas', '/cambios']) assert.equal(returnPath(saved(path), back, now), path)
    assert.equal(returnPath(saved('/escanear'), { pathname: '/', search: '?error=access_denied' }, now), '/escanear')
  })

  it('no mueve una visita normal, una ruta vieja ni una dirección externa', () => {
    assert.equal(returnPath(saved('/mercado'), { pathname: '/', search: '' }, now), null)
    assert.equal(returnPath(saved('/mercado'), { pathname: '/perfil', search: '?code=abc' }, now), null)
    assert.equal(returnPath(saved('/mercado', 16 * 60 * 1000), back, now), null)
    for (const bad of ['//evil.test', '/\\evil.test', 'https://evil.test', '']) assert.equal(returnPath(saved(bad), back, now), null, bad)
    assert.equal(returnPath(null, back, now), null)
    assert.equal(returnPath('{', back, now), null)
  })
})

describe('trustedAvatarUrl', () => {
  const project = 'https://db.supabase.co'
  const own = `${project}/storage/v1/object/public/avatars/u1/a.webp`

  it('acepta la foto propia y la de Google', () => {
    assert.equal(trustedAvatarUrl(own, project), own)
    assert.equal(trustedAvatarUrl('https://lh3.googleusercontent.com/a/x=s96-c', project), 'https://lh3.googleusercontent.com/a/x=s96-c')
  })

  it('descarta cualquier otra', () => {
    for (const bad of [
      'https://evil.test/a.png',
      'https://googleusercontent.com.evil.test/a.png',
      'http://lh3.googleusercontent.com/a',
      'https://otro.supabase.co/storage/v1/object/public/avatars/u1/a.webp',
      `${project}/storage/v1/object/public/avatars/../listing-photos/a.webp`,
      'javascript:alert(1)',
      '',
      null,
    ]) {
      assert.equal(trustedAvatarUrl(bad, project), null, String(bad))
    }
  })
})
