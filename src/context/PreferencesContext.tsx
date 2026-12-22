import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { formatDisplayAmount, type DisplayCurrency, type WesternLanguage } from '../engine/priceEngine'
import { safeGetItem, safeSetItem } from '../lib/storage'
import { getFxRates, isDisplayCurrency, peekFxRates, type FxRates } from '../services/fx'

const STORAGE_KEY = 'app-tcg.preferences'

type Preferences = {
  cardLang: WesternLanguage
  currency: DisplayCurrency
}

type PreferencesValue = Preferences & {
  setCardLang: (cardLang: WesternLanguage) => void
  setCurrency: (currency: DisplayCurrency) => void
}

const DEFAULTS: Preferences = { cardLang: 'ES-LATAM', currency: 'MXN' }

const PreferencesContext = createContext<PreferencesValue | null>(null)

function readPreferences(): Preferences {
  try {
    const raw = safeGetItem(STORAGE_KEY)
    if (!raw) return DEFAULTS
    const parsed = JSON.parse(raw) as Partial<Preferences>
    return {
      cardLang: parsed.cardLang === 'EN' ? 'EN' : 'ES-LATAM',
      currency: isDisplayCurrency(parsed.currency) ? parsed.currency : 'MXN',
    }
  } catch {
    return DEFAULTS
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(readPreferences)

  useEffect(() => {
    safeSetItem(STORAGE_KEY, JSON.stringify(prefs))
  }, [prefs])

  const value = useMemo<PreferencesValue>(
    () => ({
      ...prefs,
      setCardLang: (cardLang) => setPrefs((current) => ({ ...current, cardLang })),
      setCurrency: (currency) => setPrefs((current) => ({ ...current, currency })),
    }),
    [prefs],
  )

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

export function usePreferences(): PreferencesValue {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('usePreferences tiene que usarse dentro de PreferencesProvider.')
  return value
}

export function useFxRates(): FxRates {
  const [rates, setRates] = useState<FxRates>(peekFxRates)

  useEffect(() => {
    let active = true
    void getFxRates().then((next) => {
      if (active) setRates(next)
    })
    return () => {
      active = false
    }
  }, [])

  return rates
}

export function useFormatMoney() {
  const { currency } = usePreferences()
  const rates = useFxRates()
  return (mxn: number | null | undefined) => formatDisplayAmount(mxn, currency, rates)
}
