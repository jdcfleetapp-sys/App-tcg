import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { prefillStoreContact, shouldSaveStoreWhatsapp } from './storeContact.ts'

describe('precarga de WhatsApp en Mi tienda', () => {
  it('prellena el WhatsApp y el enlace guardados de la tienda', () => {
    assert.deepEqual(prefillStoreContact({ whatsapp: ' 5512345678 ', website: ' tutienda.com ' }), {
      whatsapp: '5512345678',
      purchaseUrl: 'tutienda.com',
      whatsappFromStore: true,
      urlFromStore: true,
    })
  })

  it('deja los campos vacíos si la tienda no tiene contacto', () => {
    assert.deepEqual(prefillStoreContact({ whatsapp: '', website: null }), {
      whatsapp: '',
      purchaseUrl: '',
      whatsappFromStore: false,
      urlFromStore: false,
    })
  })

  it('guarda el número usado al publicar si la tienda estaba vacía', () => {
    assert.equal(shouldSaveStoreWhatsapp('', '5512345678'), true)
    assert.equal(shouldSaveStoreWhatsapp('5512345678', '5512345678'), false)
    assert.equal(shouldSaveStoreWhatsapp('5512345678', '5599999999'), true)
    assert.equal(shouldSaveStoreWhatsapp('', '  '), false)
  })
})
