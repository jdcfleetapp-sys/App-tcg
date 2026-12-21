import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  DEFAULT_USD_TO_MXN,
  formatDisplayAmount,
  type DisplayCurrency,
  type WesternLanguage,
} from '../engine/priceEngine'
import { safeGetItem, safeSetItem } from '../lib/storage'
import { getFxRates } from '../services/fx'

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
      currency: parsed.currency === 'USD' ? 'USD' : 'MXN',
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

export function useFormatMoney() {
  const { currency } = usePreferences()
  const [usdToMxn, setUsdToMxn] = useState(DEFAULT_USD_TO_MXN)

  useEffect(() => {
    let active = true
    void getFxRates().then((rates) => {
      if (active) setUsdToMxn(rates.usdToMxn)
    })
    return () => {
      active = false
    }
  }, [])

  return (mxn: number | null | undefined) => formatDisplayAmount(mxn, currency, usdToMxn)
}
