export const MARKET_ENABLED_COUNTRIES = ['MX'] as const

export const COUNTRY_OPTIONS = [
  { code: 'MX', label: 'México' },
  { code: 'US', label: 'Estados Unidos' },
  { code: 'PE', label: 'Perú' },
  { code: 'CO', label: 'Colombia' },
  { code: 'CL', label: 'Chile' },
  { code: 'AR', label: 'Argentina' },
] as const

export const COUNTRY_KEY = 'app-tcg.country'

export function isCountryCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{2}$/.test(value)
}

export function marketEnabled(country: string): boolean {
  return (MARKET_ENABLED_COUNTRIES as readonly string[]).includes(country)
}

export function parseCountry(raw: string | null): string {
  if (!raw) return 'MX'
  try {
    const parsed = JSON.parse(raw) as { code?: unknown }
    return isCountryCode(parsed?.code) ? parsed.code : isCountryCode(raw) ? raw : 'MX'
  } catch {
    return isCountryCode(raw) ? raw : 'MX'
  }
}
