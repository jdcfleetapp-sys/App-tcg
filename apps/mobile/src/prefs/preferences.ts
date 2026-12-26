import { parsePreferences, PREFERENCES_KEY, serializePreferences, type StoredPreferences } from '@kardexia/shared/account/preferences'
import { safeGetItem, safeSetItem } from '@kardexia/shared/lib/storage'
import { getFxRates, peekFxRates, type FxRates } from '@kardexia/shared/pricing/fx'
import { formatDisplayAmount, type DisplayCurrency, type WesternLanguage } from '@kardexia/shared/pricing/priceEngine'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

/** Idioma de carta y moneda, con la misma clave que la web. En el teléfono no hay selector de país: MXN por defecto. */
let prefs: StoredPreferences = { cardLang: 'ES-LATAM', currency: 'MXN' }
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
  for (const listener of listeners) listener()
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
