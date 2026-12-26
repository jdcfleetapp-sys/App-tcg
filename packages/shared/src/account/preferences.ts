import { isDisplayCurrency } from '../pricing/fx.ts'
import type { DisplayCurrency, WesternLanguage } from '../pricing/priceEngine.ts'

/** Idioma de carta y moneda elegidos. La misma clave en la web y en el teléfono. */
export const PREFERENCES_KEY = 'app-tcg.preferences'

export type StoredPreferences = { cardLang: WesternLanguage; currency: DisplayCurrency }

/** Lee lo guardado; `currency` es null si nunca se eligió una (la web la deduce del país). */
export function parsePreferences(raw: string | null): { cardLang: WesternLanguage; currency: DisplayCurrency | null } {
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<StoredPreferences> | null) : null
    return {
      cardLang: parsed?.cardLang === 'EN' ? 'EN' : 'ES-LATAM',
      currency: isDisplayCurrency(parsed?.currency) ? parsed.currency : null,
    }
  } catch {
    return { cardLang: 'ES-LATAM', currency: null }
  }
}

export function serializePreferences(prefs: StoredPreferences): string {
  return JSON.stringify({ cardLang: prefs.cardLang, currency: prefs.currency })
}
