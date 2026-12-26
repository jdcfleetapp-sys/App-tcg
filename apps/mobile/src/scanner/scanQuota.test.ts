import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { configurePlatform } from '../../../../packages/shared/src/platform/platform.ts'
import { createMemoryStore } from '../lib/memoryStore.ts'
import { friendlyError } from './scanErrors.ts'
import { bindScanQuota, mexicoDay, readRemaining, remainingText, saveRemaining, scansExhausted } from './scanQuota.ts'

const writes: [string, string | null][] = []

beforeEach(() => {
  writes.length = 0
  bindScanQuota(null)
  const store = createMemoryStore((key, value) => writes.push([key, value]))
  configurePlatform({ storage: () => store, session: () => createMemoryStore() })
})

describe('mexicoDay', () => {
  it('cambia a medianoche de la Ciudad de México (06:00 UTC)', () => {
    assert.equal(mexicoDay(Date.parse('2026-12-25T05:59:59Z')), '2026-12-24')
    assert.equal(mexicoDay(Date.parse('2026-12-25T06:00:00Z')), '2026-12-25')
  })
})

describe('lecturas restantes', () => {
  it('se guardan para el mismo día de México', () => {
    const now = Date.parse('2026-12-25T18:00:00Z')
    saveRemaining(7, now)
    assert.equal(readRemaining(now), 7)
    assert.equal(writes.length, 1)
  })

  it('al cambiar el día ya no valen', () => {
    saveRemaining(0, Date.parse('2026-12-25T18:00:00Z'))
    assert.equal(readRemaining(Date.parse('2026-12-26T06:00:01Z')), null)
  })

  it('el texto dice cuántas quedan, sin tope o el límite del plan', () => {
    assert.equal(remainingText(1, false, 10), 'Te queda 1 lectura hoy')
    assert.equal(remainingText(4, false, 10), 'Te quedan 4 lecturas hoy')
    assert.equal(remainingText(0, false, 10), 'Sin lecturas hoy · Se renuevan a las 00:00 (CDMX)')
    assert.match(remainingText(null, false, 50), /^50 lecturas al día/)
    assert.equal(remainingText(3, true, 50), 'Lecturas sin tope')
  })

  it('con 0 lecturas y sin ser admin no se dispara', () => {
    assert.equal(scansExhausted(0, false), true)
    assert.equal(scansExhausted(0, true), false)
    assert.equal(scansExhausted(null, false), false)
  })

  it('el 0 de una cuenta no pasa a otra', () => {
    const now = Date.parse('2026-12-25T18:00:00Z')
    bindScanQuota('free')
    saveRemaining(0, now)
    bindScanQuota('admin')
    assert.equal(readRemaining(now), null)
    bindScanQuota('free')
    assert.equal(readRemaining(now), 0)
  })
})

describe('memoryStore', () => {
  it('lo escrito antes de leer el disco gana', () => {
    const store = createMemoryStore()
    store.setItem('a', 'nuevo')
    store.load([
      ['a', 'viejo'],
      ['b', 'disco'],
    ])
    assert.equal(store.getItem('a'), 'nuevo')
    assert.equal(store.getItem('b'), 'disco')
    assert.equal(store.length, 2)
  })

  it('solo avisa los cambios reales', () => {
    const changes: [string, string | null][] = []
    const store = createMemoryStore((key, value) => changes.push([key, value]))
    store.setItem('a', '1')
    store.setItem('a', '1')
    store.removeItem('a')
    store.removeItem('a')
    assert.deepEqual(changes, [
      ['a', '1'],
      ['a', null],
    ])
  })
})

describe('friendlyError', () => {
  it('nunca muestra el inglés de la red', () => {
    assert.equal(friendlyError(new TypeError('Network request failed'), 'x'), 'Sin conexión. Revisa tu internet e inténtalo otra vez.')
  })

  it('explica el tiempo agotado', () => {
    const timeout = Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })
    assert.equal(friendlyError(timeout, 'x'), 'La conexión tardó demasiado. Inténtalo otra vez.')
  })

  it('el catálogo caído no muestra el código', () => {
    assert.equal(friendlyError(new Error('TCGdex 503'), 'x'), 'El catálogo no respondió. Inténtalo otra vez.')
  })

  it('respeta los mensajes en español y usa el de respaldo si no hay', () => {
    assert.equal(friendlyError(new Error('No encontré esa carta.'), 'x'), 'No encontré esa carta.')
    assert.equal(friendlyError(null, 'No pude leer la carta.'), 'No pude leer la carta.')
  })
})
