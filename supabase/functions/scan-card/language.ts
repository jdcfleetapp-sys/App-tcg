/** Idioma de una carta según el texto que Gemini dice haber leído en ella. Sin red, para poder probarlo. */
export type ScanLanguage = 'ES-LATAM' | 'EN' | 'JP'

const SPANISH = /[ñ¿¡]|\b(ps|debilidad|resistencia|retirada|coste|costo|basico|fase|ataque|habilidad|entrenador|partidario|energia|dano|moneda|evoluciona|cuando|puedes|este|esta|el|la|los|las|del|de|tu|una?)\b/
const ENGLISH = /\b(hp|weakness|resistance|retreat|basic|stage|ability|trainer|supporter|energy|damage|flip|coin|evolves|when|you|your|this|the|of|from|an?)\b/
const UNIVERSAL = /\b(pokemon|ex|gx|v|vmax|vstar|tcg|nintendo|creatures|game|freak|illus)\b/g

function fold(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u0302\u0304-\u036f]/g, '').normalize('NFC').toLowerCase()
}

/**
 * Meowth, Eevee o Pikachu se llaman igual en inglés y español: el nombre no prueba el idioma. Sin otra
 * palabra leída devuelve null y decide la mayoría de la página.
 */
export function provenLanguage(language: ScanLanguage | null, text: unknown, name: string): ScanLanguage | null {
  if (language === 'JP') return 'JP'
  const own = new Set(fold(name).split(/[^\p{L}]+/u))
  const words = (typeof text === 'string' ? fold(text) : '')
    .replace(UNIVERSAL, ' ')
    .split(/[^\p{L}¿¡]+/u)
    .filter((word) => word.length > 1 && !own.has(word) && !/^(null|none|unknown|desconocido)$/.test(word))
    .join(' ')
  if (!words) return null
  const spanish = SPANISH.test(words)
  const english = ENGLISH.test(words)
  if (spanish !== english) return spanish ? 'ES-LATAM' : 'EN'
  return language
}
