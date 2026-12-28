import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { prefillStoreContact, shouldSaveStoreWhatsapp, storeContactFrom, storeDetailsWithWhatsapp, storeMissingText, whatsappDigits } from './storeContact.ts'

describe('precarga de WhatsApp en Mi tienda', () => {
  it('prellena el WhatsApp y el enlace guardados de la tienda', () => {
    assert.deepEqual(prefillStoreContact({ whatsapp: ' 5512345678 ', website: ' tutienda.com ' }), {
      whatsapp: '5512345678',
      purchaseUrl: 'tutienda.com',
      whatsappFromStore: true,
      urlFromStore: true,
    })
  })

  it('una tienda registrada en la web precarga su WhatsApp en la app', () => {
    const contact = storeContactFrom({ status: 'approved', contact_whatsapp: '5512345678', website_url: 'https://tienda.mx' })
    assert.deepEqual(contact, { whatsapp: '5512345678', website: 'https://tienda.mx', registered: true })
    assert.equal(prefillStoreContact(contact).whatsapp, '5512345678')
  })

  it('una cuenta verificada sin ficha de tienda no tiene contacto y el aviso dice cuál cuenta es', () => {
    assert.deepEqual(storeContactFrom(null), { whatsapp: '', website: '', registered: false })
    assert.match(storeMissingText('yo@ejemplo.com'), /^La cuenta yo@ejemplo\.com aún no tiene datos de tienda/)
    assert.match(storeMissingText(null), /^Tu cuenta aún/)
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

  it('deja solo los dígitos y rechaza números incompletos', () => {
    assert.equal(whatsappDigits('+52 55 1234 5678'), '525512345678')
    assert.equal(whatsappDigits('12345'), null)
    assert.equal(whatsappDigits(''), null)
  })

  it('cambia el número sin perder el resto de los datos de tienda', () => {
    const row = {
      seller_type: 'both',
      store_name: 'Tienda',
      contact_whatsapp: '5500000000',
      city: 'Puebla',
      state: 'Puebla',
      address: 'Calle 1 número 2',
      ships: true,
      meets_in_person: false,
      facebook_url: null,
      instagram_url: null,
      website_url: 'https://tienda.mx',
      photo_paths: ['u/a.webp'],
      about: 'Vendo cartas Pokémon desde 2015.',
    }
    const { contact_whatsapp: _old, ...rest } = row
    assert.deepEqual(storeDetailsWithWhatsapp(row, '5512345678'), { ...rest, whatsapp: '5512345678' })
  })
})
