import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LISTING_FORM_HINT, listingFormIssue, parseListingPrice } from './listingDraft.ts'

describe('alta de publicación en Mi tienda', () => {
  it('pide nombre y un precio válido en MXN', () => {
    assert.equal(listingFormIssue('', '100'), LISTING_FORM_HINT)
    assert.equal(listingFormIssue('Charizard', ''), LISTING_FORM_HINT)
    assert.equal(listingFormIssue('Charizard', '0'), LISTING_FORM_HINT)
    assert.equal(listingFormIssue('Charizard', '1,016'), null)
  })

  it('lee precios con coma de miles o centavos', () => {
    assert.equal(parseListingPrice('1,016'), 1016)
    assert.equal(parseListingPrice('8.41'), 8.41)
    assert.equal(parseListingPrice('abc'), null)
  })
})
