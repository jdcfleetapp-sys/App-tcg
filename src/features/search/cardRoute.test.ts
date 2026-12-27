import { describe, expect, it } from 'vitest'
import { cardIdFromPath, cardPath, cardQueryFromSearch } from './cardRoute'

describe('ruta de la ficha /carta/:cardId', () => {
  it('lee el id y conserva idioma y variante', () => {
    expect(cardIdFromPath('/carta/sv3-125')).toBe('sv3-125')
    expect(cardIdFromPath('/carta/ja%3Asv3-1/')).toBe('ja:sv3-1')
    expect(cardQueryFromSearch('?lang=EN&variant=holofoil')).toEqual({ lang: 'EN', variant: 'holofoil' })
    expect(cardPath('sv3-125', { lang: 'ES-LATAM', variant: 'holofoil' })).toBe('/carta/sv3-125?lang=ES-LATAM&variant=holofoil')
  })

  it('ignora una dirección que no es ficha', () => {
    expect(cardIdFromPath('/explorar')).toBeNull()
    expect(cardQueryFromSearch('?lang=FR')).toEqual({ lang: null, variant: null })
  })
})
