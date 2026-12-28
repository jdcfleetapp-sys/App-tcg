import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { friendlyError } from '../../../../packages/shared/src/text/friendlyError.ts'

const FALLBACK = 'No pude cargar tus publicaciones.'

describe('friendlyError', () => {
  it('nunca muestra un mensaje técnico en inglés', () => {
    for (const text of [
      'new row violates row-level security policy for table "binders"',
      'permission denied for table profiles',
      'Could not find the function public.is_admin without parameters in the schema cache',
      "Cannot read property 'id' of undefined",
      'JSON object requested, multiple (or no) rows returned',
      'Edge Function returned a non-2xx status code',
    ]) {
      assert.equal(friendlyError(new Error(text), FALLBACK), FALLBACK, text)
    }
  })

  it('traduce red, tiempo agotado y sesión vencida', () => {
    assert.match(friendlyError(new TypeError('Network request failed'), FALLBACK), /Sin conexión/)
    assert.match(friendlyError(new Error('TypeError: Failed to fetch'), FALLBACK), /Sin conexión/)
    assert.match(friendlyError(new Error('signal timed out'), FALLBACK), /tardó demasiado/)
    assert.match(friendlyError(new Error('JWT expired'), FALLBACK), /sesión venció/)
  })

  it('respeta los avisos propios en español', () => {
    for (const text of ['Puedes tener hasta 15 publicaciones activas en la cuenta gratuita.', 'Llegaste a tu límite de 15 publicaciones activas.', 'No encontré una de las fotos. Súbela otra vez.']) {
      assert.equal(friendlyError(new Error(text), FALLBACK), text)
    }
    assert.equal(friendlyError(undefined, FALLBACK), FALLBACK)
  })
})
