import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LISTING_FORM_HINT, listingDraftIssue, listingFormIssue, parseListingPrice, parseListingStock, readPurchaseUrl } from './listingDraft.ts'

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
    assert.equal(parseListingPrice('8,41'), 8.41)
    assert.equal(parseListingPrice('1,016.50'), 1016.5)
    assert.equal(parseListingPrice('abc'), null)
  })

  it('valida el alta completa con una sola frase', () => {
    const base = { category: 'card' as const, title: 'Charizard', picked: true, sealedType: 'ETB', price: '120', stock: '1', purchaseUrl: '', photos: 1 }
    assert.equal(listingDraftIssue(base), null)
    assert.equal(listingDraftIssue({ ...base, picked: false }), 'Elige la carta del catálogo para publicar.')
    assert.equal(listingDraftIssue({ ...base, photos: 0 }), 'Agrega al menos una foto de la carta.')
    assert.equal(listingDraftIssue({ ...base, category: 'sealed', picked: false, title: 'ETB 151', photos: 0 }), null)
    assert.equal(parseListingStock('2'), 2)
    assert.equal(readPurchaseUrl('tutienda.com/carta'), 'https://tutienda.com/carta')
  })
})
