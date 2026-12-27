import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isCanceledSearch, searchFailureMessage } from './searchStatus.ts'

describe('error de búsqueda en Explorar', () => {
  it('ignora AbortError y el fetch cancelado de una búsqueda vieja', () => {
    const abort = Object.assign(new Error('Fetch request has been canceled'), { name: 'AbortError' })
    assert.equal(isCanceledSearch(abort), true)
    assert.equal(searchFailureMessage(abort, true), null)
    assert.equal(searchFailureMessage(new TypeError('Fetch request has been canceled'), true), null)
  })

  it('un timeout real sale en español, sin el inglés de React Native', () => {
    const canceled = new TypeError('Fetch request has been canceled')
    assert.equal(searchFailureMessage(canceled, false), 'La búsqueda tardó demasiado. Inténtalo otra vez.')
    const timeout = Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })
    assert.equal(searchFailureMessage(timeout, false), 'La búsqueda tardó demasiado. Inténtalo otra vez.')
    assert.doesNotMatch(searchFailureMessage(canceled, false) ?? '', /Fetch request has been canceled/)
  })
})
