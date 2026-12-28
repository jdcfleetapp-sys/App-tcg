import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanTraits } from './traits.ts'

const NO_ART = { art_style: null, dominant_palette: null, has_scene_background: null, has_trainer_character: null }

test('acepta solo los valores conocidos y distingue ex de EX', () => {
  assert.deepEqual(cleanTraits({ energyType: 'Darkness', borderColor: 'Silver', cardMechanic: 'EX', artStyle: 'Full Art' }), {
    energyType: 'Darkness', borderColor: 'silver', cardMechanic: 'EX', artStyle: 'full_art', ...NO_ART,
  })
  assert.equal(cleanTraits({ cardMechanic: 'ex' }).cardMechanic, 'ex')
  assert.equal(cleanTraits({ cardMechanic: 'mega' }).cardMechanic, 'Mega')
})

test('una respuesta sin rasgos, como las anteriores, los deja vacíos', () => {
  const empty = { energyType: null, borderColor: null, cardMechanic: null, artStyle: null, ...NO_ART }
  assert.deepEqual(cleanTraits({ name: 'Zarude', hp: 130 }), empty)
  assert.deepEqual(cleanTraits({ borderColor: 'gris', cardMechanic: 7, artStyle: 'null', energyType: 'null' }), empty)
})

test('art_style llena también el estilo general que leen las versiones anteriores', () => {
  const traits = cleanTraits({ art_style: 'Alt Art Scene', dominant_palette: 'dark', has_scene_background: true, has_trainer_character: false })
  assert.equal(traits.art_style, 'alt_art_scene')
  assert.equal(traits.artStyle, 'illustration')
  assert.equal(traits.dominant_palette, 'dark')
  assert.equal(traits.has_scene_background, true)
  assert.equal(traits.has_trainer_character, false)
  assert.equal(cleanTraits({ art_style: 'rainbow_rare' }).artStyle, 'gold')
  assert.equal(cleanTraits({ art_style: 'otra' }).artStyle, null)
})

test('las rarezas de arte completo se traducen a una clase conocida', () => {
  assert.equal(cleanTraits({ art_style: 'special_illustration_rare' }).art_style, 'illustration_rare')
  assert.equal(cleanTraits({ art_style: 'full_art' }).artStyle, 'full_art')
  assert.equal(cleanTraits({ art_style: 'hyper_rare' }).artStyle, 'gold')
})

test('sin recuadro de arte, una carta común o un Estadio no se leen como regulares', () => {
  const seen = (cardMechanic: string, has_art_frame: boolean | null) => cleanTraits({ cardMechanic, has_art_frame, art_style: 'regular' }).artStyle
  assert.equal(seen('standard', false), 'illustration')
  assert.equal(seen('Trainer', false), 'full_art')
  assert.equal(seen('ex', false), 'standard')
  assert.equal(seen('standard', true), 'standard')
  assert.equal(seen('standard', null), 'standard')
})
