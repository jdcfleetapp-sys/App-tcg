export const DISPLAY_NAME_MAX = 30

const EDGE = 'A-Za-z0-9À-ÖØ-öø-ÿ'
const PATTERN = new RegExp(`^[${EDGE}][${EDGE} ._'&-]*[${EDGE}.]$`)

export function cleanDisplayName(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim()
}

export function isDisplayName(value: string): boolean {
  return value.length >= 2 && value.length <= DISPLAY_NAME_MAX && !value.includes('  ') && PATTERN.test(value)
}
