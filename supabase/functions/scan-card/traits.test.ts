import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanTraits } from './traits.ts'

test('acepta solo los valores conocidos y distingue ex de EX', () => {
  assert.deepEqual(cleanTraits({ energyType: 'Darkness', borderColor: 'Silver', cardMechanic: 'EX', artStyle: 'Full Art' }), {
    energyType: 'Darkness', borderColor: 'silver', cardMechanic: 'EX', artStyle: 'full_art',
  })
  assert.equal(cleanTraits({ cardMechanic: 'ex' }).cardMechanic, 'ex')
  assert.equal(cleanTraits({ cardMechanic: 'mega' }).cardMechanic, 'Mega')
})

test('una respuesta sin rasgos, como las anteriores, los deja vacíos', () => {
  const empty = { energyType: null, borderColor: null, cardMechanic: null, artStyle: null }
  assert.deepEqual(cleanTraits({ name: 'Zarude', hp: 130 }), empty)
  assert.deepEqual(cleanTraits({ borderColor: 'gris', cardMechanic: 7, artStyle: 'null', energyType: 'null' }), empty)
})
