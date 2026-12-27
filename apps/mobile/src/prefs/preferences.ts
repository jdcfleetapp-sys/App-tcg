import { COUNTRY_KEY, parseCountry } from '@kardexia/shared/account/country'
import { parsePreferences, PREFERENCES_KEY, serializePreferences, type StoredPreferences } from '@kardexia/shared/account/preferences'
import { safeGetItem, safeSetItem } from '@kardexia/shared/lib/storage'
import { getFxRates, peekFxRates, type FxRates } from '@kardexia/shared/pricing/fx'
import { formatPortfolioAmount } from '@kardexia/shared/pricing/currency'
import { formatDisplayAmount, type DisplayCurrency, type WesternLanguage } from '@kardexia/shared/pricing/priceEngine'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

/** Idioma de carta, moneda y país, con las mismas claves que la web. País por defecto: MX. */
let prefs: StoredPreferences = { cardLang: 'ES-LATAM', currency: 'MXN' }
let country = 'MX'
const listeners = new Set<() => void>()

function commit(next: StoredPreferences) {
  prefs = next
  safeSetItem(PREFERENCES_KEY, serializePreferences(next))
  for (const listener of listeners) listener()
}

/** Se llama cuando el almacenamiento ya se leyó. */
export function loadPreferences() {
  const saved = parsePreferences(safeGetItem(PREFERENCES_KEY))
  prefs = { cardLang: saved.cardLang, currency: saved.currency ?? 'MXN' }
  country = parseCountry(safeGetItem(COUNTRY_KEY))
  for (const listener of listeners) listener()
}

export function setCountry(next: string) {
  const code = parseCountry(next)
  if (code === country) return
  country = code
  safeSetItem(COUNTRY_KEY, JSON.stringify({ code, manual: true }))
  for (const listener of listeners) listener()
}

export function useCountry(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => country,
  )
}

export function setCardLang(cardLang: WesternLanguage) {
  if (cardLang !== prefs.cardLang) commit({ ...prefs, cardLang })
}

export function setCurrency(currency: DisplayCurrency) {
  if (currency !== prefs.currency) commit({ ...prefs, currency })
}

export function usePreferences(): StoredPreferences {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => prefs,
  )
}

export function useFxRates(): FxRates {
  const [rates, setRates] = useState<FxRates>(peekFxRates)
  useEffect(() => {
    let active = true
    void getFxRates()
      .then((next) => {
        if (active) setRates(next)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])
  return rates
}

/** Formatea un monto en MXN en la moneda elegida. */
export function useMoney(): (mxn: number | null | undefined) => string {
  const { currency } = usePreferences()
  const fx = useFxRates()
  return useCallback((mxn) => formatDisplayAmount(mxn, currency, fx), [currency, fx])
}

/** Totales de carpeta y precios de carta: sin centavos desde 20. */
export function usePortfolioMoney(): (mxn: number | null | undefined) => string {
  const { currency } = usePreferences()
  const fx = useFxRates()
  return useCallback((mxn) => formatPortfolioAmount(mxn, currency, fx), [currency, fx])
}
