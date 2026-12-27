const COUNTRY_LABELS: Record<string, string> = {
  MX: 'México',
  US: 'Estados Unidos',
  PE: 'Perú',
  CO: 'Colombia',
  CL: 'Chile',
  AR: 'Argentina',
}

export function countryLabel(code: string): string {
  return COUNTRY_LABELS[code] ?? code
}

export function selectorRow(label: string, value: string): { label: string; value: string } {
  return { label, value }
}
