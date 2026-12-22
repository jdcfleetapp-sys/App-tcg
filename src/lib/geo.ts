import type { DisplayCurrency } from '../engine/priceEngine'
import { safeGetItem, safeSetItem } from './storage'

export const MARKET_ENABLED_COUNTRIES = ['MX'] as const

export const COUNTRY_OPTIONS = [
  { code: 'MX', label: 'México' },
  { code: 'US', label: 'Estados Unidos' },
  { code: 'PE', label: 'Perú' },
  { code: 'CO', label: 'Colombia' },
  { code: 'CL', label: 'Chile' },
  { code: 'AR', label: 'Argentina' },
] as const

export type CountryCode = (typeof COUNTRY_OPTIONS)[number]['code'] | string

const COUNTRY_KEY = 'app-tcg.country'

type StoredCountry = {
  code: string
  manual: boolean
}

export function isCountryCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{2}$/.test(value)
}

export function marketEnabled(country: string): boolean {
  return (MARKET_ENABLED_COUNTRIES as readonly string[]).includes(country)
}

export function currencyForCountry(country: string): DisplayCurrency {
  if (country === 'PE') return 'PEN'
  if (country === 'CO') return 'COP'
  if (country === 'CL') return 'CLP'
  if (country === 'AR') return 'ARS'
  if (country === 'MX') return 'MXN'
  return 'USD'
}

export function countryFromTimeZone(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  if (timeZone === 'America/Lima') return 'PE'
  if (timeZone === 'America/Bogota') return 'CO'
  if (timeZone === 'America/Santiago') return 'CL'
  if (timeZone.startsWith('America/Argentina/')) return 'AR'
  if (timeZone === 'America/Mexico_City' || timeZone === 'America/Cancun' || timeZone === 'America/Monterrey' || timeZone === 'America/Merida' || timeZone === 'America/Mazatlan' || timeZone === 'America/Chihuahua' || timeZone === 'America/Hermosillo' || timeZone === 'America/Tijuana' || timeZone === 'America/Bahia_Banderas' || timeZone === 'America/Matamoros' || timeZone === 'America/Ojinaga') {
    return 'MX'
  }
  return 'MX'
}

export function readStoredCountry(): StoredCountry | null {
  try {
    const raw = safeGetItem(COUNTRY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredCountry>
    if (!isCountryCode(parsed.code)) return null
    return { code: parsed.code, manual: parsed.manual === true }
  } catch {
    return null
  }
}

export function writeStoredCountry(code: string, manual: boolean): void {
  if (!isCountryCode(code)) return
  safeSetItem(COUNTRY_KEY, JSON.stringify({ code, manual }))
}

export async function detectCountry(): Promise<string> {
  const stored = readStoredCountry()
  if (stored?.manual) return stored.code

  try {
    const response = await fetch('/api/geo', { cache: 'no-store' })
    if (response.ok) {
      const body = (await response.json()) as { country?: unknown }
      if (isCountryCode(body.country)) return body.country
    }
  } catch {
    // En local o sin red se usa la zona horaria.
  }

  return stored?.code ?? countryFromTimeZone()
}
