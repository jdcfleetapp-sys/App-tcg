import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DISPLAY_CURRENCIES } from '../../../../packages/shared/src/pricing/currency.ts'
import { COUNTRY_OPTIONS } from '../../../../packages/shared/src/account/country.ts'
import { countryLabel, selectorRow } from './settingsRows.ts'

describe('selectores de Ajustes', () => {
  it('muestra la moneda y el país en una fila tipo selector', () => {
    assert.deepEqual(selectorRow('Moneda', 'MXN'), { label: 'Moneda', value: 'MXN' })
    assert.equal(countryLabel('MX'), 'México')
    assert.equal(DISPLAY_CURRENCIES.length, 6)
    assert.equal(COUNTRY_OPTIONS.length, 6)
  })

  it('cae al código si el país no está en la lista', () => {
    assert.equal(countryLabel('ZZ'), 'ZZ')
  })
})
