import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { formatPortfolioAmount } from '../lib/currency'
import { type DisplayCurrency, type WesternLanguage } from '../engine/priceEngine'
import {
  currencyForCountry,
  detectCountry,
  marketEnabled,
  readStoredCountry,
  writeStoredCountry,
  countryFromTimeZone,
} from '../lib/geo'
import { safeGetItem, safeSetItem } from '../lib/storage'
import { getFxRates, peekFxRates, type FxRates } from '../services/fx'
import { parsePreferences, PREFERENCES_KEY as STORAGE_KEY, serializePreferences } from '@kardexia/shared/account/preferences'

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
  const raw = safeGetItem(STORAGE_KEY)
  if (!raw) {
    return {
      prefs: { ...DEFAULTS, country, currency: currencyForCountry(country) },
      hadCurrency: false,
    }
  }
  const saved = parsePreferences(raw)
  return {
    prefs: { cardLang: saved.cardLang, currency: saved.currency ?? 'MXN', country },
    hadCurrency: saved.currency != null,
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const initial = readSavedPreferences()
  const [prefs, setPrefs] = useState<Preferences>(initial.prefs)
  const [hadCurrency] = useState(initial.hadCurrency)

  useEffect(() => {
    safeSetItem(STORAGE_KEY, serializePreferences(prefs))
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
  return (mxn: number | null | undefined) => formatPortfolioAmount(mxn, currency, rates)
}
