import { describe, expect, it } from 'vitest'
import { searchForSection, sectionFromSearch } from './marketSection'

describe('pestaña de Mercado en la dirección', () => {
  it('lee y escribe cada pestaña', () => {
    expect(searchForSection('', 'stores')).toBe('?tab=tiendas')
    expect(searchForSection('?tab=tiendas', 'p2p')).toBe('?tab=cartas')
    expect(searchForSection('?tab=tiendas', 'sealed')).toBe('')
    expect(sectionFromSearch('?tab=tiendas')).toBe('stores')
    expect(sectionFromSearch('?tab=cartas')).toBe('p2p')
  })

  it('ignora valores desconocidos y conserva otros parámetros', () => {
    expect(sectionFromSearch('?tab=otra')).toBeNull()
    expect(sectionFromSearch('')).toBeNull()
    expect(searchForSection('?utm=x', 'stores')).toBe('?utm=x&tab=tiendas')
  })
})
