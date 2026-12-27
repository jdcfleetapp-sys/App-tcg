/** Idioma de un producto sellado a partir del título y del valor guardado. */

export type SealedLanguage = 'ES-LATAM' | 'EN' | 'JP' | 'ZH' | 'Mixto EN/ES'

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

const CHINESE =
  /\b(chinese|simplified|traditional|s-chinese|t-chinese|chino|china)\b|\bcs\d|\bzh\b|简体|繁體|中文/

const MIXED =
  /\b(mixto|mixed|en\s*\/\s*es|es\s*\/\s*en|english\s*(and|&|\/)\s*spanish|spanish\s*(and|&|\/)\s*english|ingles\s*y\s*espanol|espanol\s*e\s*ingles)\b/

const JAPANESE = /\b(japanese|japan|japones|jp)\b|日本語/

const ENGLISH = /\b(english|ingles|en)\b/

const ENGLISH_WORD = /\b(english|ingles)\b/

const SPANISH = /\b(spanish|espanol|latam|es-latam|latino)\b/

function mentionsBothLanguages(value: string): boolean {
  return SPANISH.test(value) && ENGLISH_WORD.test(value)
}

/** Detecta chino (`ZH`) y lotes mixtos (`Mixto EN/ES`) aunque el registro diga ES-LATAM. */
export function inferSealedLanguage(productName: string, stored?: string | null): SealedLanguage {
  const name = fold(productName.trim())
  const saved = (stored ?? '').trim()
  if (CHINESE.test(name) || CHINESE.test(fold(saved))) return 'ZH'
  if (MIXED.test(name) || MIXED.test(fold(saved)) || mentionsBothLanguages(name) || mentionsBothLanguages(fold(saved))) return 'Mixto EN/ES'
  if (saved === 'ZH' || saved === 'Mixto EN/ES' || saved === 'JP' || saved === 'EN' || saved === 'ES-LATAM') {
    if (saved === 'ES-LATAM' && JAPANESE.test(name)) return 'JP'
    if (saved === 'ES-LATAM' && ENGLISH.test(name) && !SPANISH.test(name)) return 'EN'
    return saved
  }
  if (JAPANESE.test(name)) return 'JP'
  if (ENGLISH.test(name) && !SPANISH.test(name)) return 'EN'
  return 'ES-LATAM'
}
