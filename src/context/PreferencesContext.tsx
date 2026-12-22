import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { formatDisplayAmount, type DisplayCurrency, type WesternLanguage } from '../engine/priceEngine'
import {
  currencyForCountry,
  detectCountry,
  marketEnabled,
  readStoredCountry,
  writeStoredCountry,
  countryFromTimeZone,
} from '../lib/geo'
import { safeGetItem, safeSetItem } from '../lib/storage'
import { getFxRates, isDisplayCurrency, peekFxRates, type FxRates } from '../services/fx'

const STORAGE_KEY = 'app-tcg.preferences'

type Preferences = {
  cardLang: WesternLanguage
  currency: DisplayCurrency
  country: string
}

type PreferencesValue = Preferences & {
  marketEnabled: boolean
  setCardLang: (cardLang: WesternLanguage) => void
  setCurrency: (currency: DisplayCurrency) => void
  setCountry: (country: string) => void
}

const DEFAULTS: Preferences = { cardLang: 'ES-LATAM', currency: 'MXN', country: 'MX' }

const PreferencesContext = createContext<PreferencesValue | null>(null)

function readSavedPreferences(): { prefs: Preferences; hadCurrency: boolean } {
  const storedCountry = readStoredCountry()
  const country = storedCountry?.code ?? countryFromTimeZone()
  try {
    const raw = safeGetItem(STORAGE_KEY)
    if (!raw) {
      return {
        prefs: { ...DEFAULTS, country, currency: currencyForCountry(country) },
        hadCurrency: false,
      }
    }
    const parsed = JSON.parse(raw) as Partial<Preferences>
    return {
      prefs: {
        cardLang: parsed.cardLang === 'EN' ? 'EN' : 'ES-LATAM',
        currency: isDisplayCurrency(parsed.currency) ? parsed.currency : 'MXN',
        country,
      },
      hadCurrency: isDisplayCurrency(parsed.currency),
    }
  } catch {
    return { prefs: { ...DEFAULTS, country }, hadCurrency: false }
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const initial = readSavedPreferences()
  const [prefs, setPrefs] = useState<Preferences>(initial.prefs)
  const [hadCurrency] = useState(initial.hadCurrency)

  useEffect(() => {
    safeSetItem(STORAGE_KEY, JSON.stringify({ cardLang: prefs.cardLang, currency: prefs.currency }))
  }, [prefs.cardLang, prefs.currency])

  useEffect(() => {
    let active = true
    void detectCountry().then((country) => {
      if (!active) return
      const stored = readStoredCountry()
      if (stored?.manual) return
      writeStoredCountry(country, false)
      setPrefs((current) => ({
        ...current,
        country,
        currency: hadCurrency ? current.currency : currencyForCountry(country),
      }))
    })
    return () => {
      active = false
    }
  }, [hadCurrency])

  const value = useMemo<PreferencesValue>(
    () => ({
      ...prefs,
      marketEnabled: marketEnabled(prefs.country),
      setCardLang: (cardLang) => setPrefs((current) => ({ ...current, cardLang })),
      setCurrency: (currency) => setPrefs((current) => ({ ...current, currency })),
      setCountry: (country) => {
        writeStoredCountry(country, true)
        setPrefs((current) => ({ ...current, country }))
      },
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
