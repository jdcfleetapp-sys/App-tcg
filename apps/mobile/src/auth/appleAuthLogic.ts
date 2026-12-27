const EDGE = 'A-Za-z0-9À-ÖØ-öø-ÿ'
const DISPLAY_NAME = new RegExp(`^[${EDGE}][${EDGE} ._'&-]*[${EDGE}.]$`)

export function isAppleCancel(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  if (code === 'ERR_REQUEST_CANCELED') return true
  const message = error instanceof Error ? error.message : String(error ?? '')
  return /ERR_REQUEST_CANCELED|canceled|cancelled/i.test(message)
}

export function appleFullName(fullName: { givenName?: string | null; middleName?: string | null; familyName?: string | null } | null | undefined): string {
  if (!fullName) return ''
  return [fullName.givenName, fullName.middleName, fullName.familyName]
    .map((part) => (part ?? '').normalize('NFC').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' ')
}

/** Nombre visible si cabe en `profiles.display_name`; si no, se queda solo en los metadatos de Auth. */
export function appleDisplayName(fullName: string): string | null {
  const name = fullName.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (name.length < 2 || name.length > 30 || name.includes('  ') || !DISPLAY_NAME.test(name)) return null
  return name
}
