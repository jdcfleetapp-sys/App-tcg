export const DISPLAY_NAME_MAX = 30

const EDGE = 'A-Za-z0-9À-ÖØ-öø-ÿ'
/** Mismo formato que `profiles_display_name_format` (`032`). */
const PATTERN = new RegExp(`^[${EDGE}][${EDGE} ._'&-]*[${EDGE}.]$`)

/** Sin espacios de más y con los acentos en un solo carácter, como los espera la base. */
export function cleanDisplayName(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim()
}

export function isDisplayName(value: string): boolean {
  return value.length >= 2 && value.length <= DISPLAY_NAME_MAX && !value.includes('  ') && PATTERN.test(value)
}
