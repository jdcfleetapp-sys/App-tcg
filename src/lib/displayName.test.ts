import assert from 'node:assert/strict'
import { it } from 'node:test'
import { cleanDisplayName, isDisplayName } from './displayName'

it('acepta nombres con mayúsculas, espacios y acentos', () => {
  for (const name of ['JDC Fleet', 'JD', 'José Núñez', "O'Neil & Co.", 'jdc_fleet']) assert.equal(isDisplayName(name), true, name)
})

it('rechaza nombres cortos, largos o con caracteres engañosos', () => {
  for (const name of ['J', 'a'.repeat(31), ' JD', 'JD ', 'J  D', '<b>', 'JD\u200B', 'JD\u202Efleet', 'Кardexia', '🙂🙂', '--']) {
    assert.equal(isDisplayName(name), false, name)
  }
})

it('limpia espacios y une los acentos', () => {
  assert.equal(cleanDisplayName('  JDC \t Fleet '), 'JDC Fleet')
  assert.equal(cleanDisplayName('Jose\u0301'), 'José')
})
