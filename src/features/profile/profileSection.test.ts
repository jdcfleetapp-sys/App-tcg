import { expect, it } from 'vitest'
import { profileSectionFrom, searchForProfile, type ProfileSection } from './profileSection'

const at = (search: string, pathname = '/perfil') => profileSectionFrom({ pathname, search })

it('cada sección se recupera de su propia dirección', () => {
  for (const section of ['resumen', 'suscripcion', 'vendedor', 'ajustes', 'solicitudes', 'estadisticas', 'avisos', 'cuentas-pro'] satisfies ProfileSection[]) {
    expect(at(searchForProfile('', section))).toBe(section)
  }
  expect(searchForProfile('', 'vendedor')).toBe('?tab=tienda')
  expect(searchForProfile('?tab=ajustes', 'resumen')).toBe('')
})

it('abre Resumen con una pestaña desconocida o fuera de Mi perfil', () => {
  expect(at('?tab=otra')).toBe('resumen')
  expect(at('')).toBe('resumen')
  expect(at('?tab=ajustes', '/mercado')).toBe('resumen')
})

it('al volver de pagar abre PRO y conserva el aviso del pago', () => {
  expect(at('?suscripcion=ok')).toBe('suscripcion')
  expect(at('?suscripcion=ok&tab=ajustes')).toBe('suscripcion')
  expect(searchForProfile('?suscripcion=ok', 'suscripcion')).toBe('?suscripcion=ok&tab=pro')
})
