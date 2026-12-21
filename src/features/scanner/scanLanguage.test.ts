import { describe, expect, it } from 'vitest'
import { normalizeScanLanguage, scanLanguageFor } from './matchScan'

describe('idioma detectado del escáner', () => {
  it('acepta ES-LATAM, EN y los valores viejos es/en', () => {
    expect(normalizeScanLanguage('ES-LATAM')).toBe('ES-LATAM')
    expect(normalizeScanLanguage('EN')).toBe('EN')
    expect(normalizeScanLanguage('es')).toBe('ES-LATAM')
    expect(normalizeScanLanguage('en')).toBe('EN')
  })

  it('devuelve null si el idioma no se distingue', () => {
    expect(normalizeScanLanguage(null)).toBeNull()
    expect(normalizeScanLanguage('other')).toBeNull()
    expect(normalizeScanLanguage('')).toBeNull()
  })

  it('usa el idioma del navbar cuando la lectura viene vacía', () => {
    expect(scanLanguageFor(null, 'ES-LATAM')).toBe('ES-LATAM')
    expect(scanLanguageFor('EN', 'ES-LATAM')).toBe('EN')
  })
})
